import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { todayJst } from '../../lib/jst'
import { buildKeywords, extractItemName, isRelevant, isSingleItemListing, type ListingContext } from '../../lib/priceMatch'

const supabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!
)

const YAHOO_APP_ID = process.env.YAHOO_APP_ID ?? ''

const CACHE_TTL_HOURS = 6
const PRICE_MIN = 500
const PRICE_MAX = 200_000

// ─── Yahoo! ショッピング API（安定価格） ────────────────────────────────────

// ctx：同じくじの賞とくじの名前（出品がどの賞・どの弾のものかを確かめる。2026-12-28）
type Target = { grade: string; itemName: string; ctx: ListingContext }

// 安い順の 10 件だと、同じキャラの安いグッズばかりが残って販売価格が低く出る（2026-11-28、To LOVEる A賞 1,180 円）。
// おすすめ順の 20 件から、目当ての賞を 1 つだけ売っている出品の中央値を取る。
async function fetchYahooShoppingPrice(keyword: string, target: Target): Promise<number | null> {
  if (!YAHOO_APP_ID) return null
  try {
    const params = new URLSearchParams({
      appid: YAHOO_APP_ID,
      query: keyword,
      results: '20',
      sort: '-score',
    })
    const res = await fetch(
      `https://shopping.yahooapis.jp/ShoppingWebService/V3/itemSearch?${params}`,
      { signal: AbortSignal.timeout(8000) }
    )
    if (!res.ok) return null
    const data = await res.json()
    const prices: number[] = []
    for (const hit of data.hits ?? []) {
      const price = hit.price
      const name = hit.name ?? ''
      if (price && PRICE_MIN <= price && price <= PRICE_MAX && isRelevant(keyword, name) && isSingleItemListing(name, target.grade, target.itemName, target.ctx)) {
        prices.push(price)
      }
    }
    return prices.length > 0 ? calcMedian(prices) : null
  } catch {
    return null
  }
}

// ─── Yahoo! オークション 落札済み検索（直接スクレイピング） ─────────────────
// robots.txt で /closedsearch/closedsearch が明示的に許可されているパス

type AuctionRange = { min: number; max: number }

async function fetchYahooAuctionClosedRange(keyword: string, target: Target): Promise<AuctionRange | null> {
  try {
    const params = new URLSearchParams({
      p: keyword,
      n: '20',
      s1: 'end',
      o1: 'd',
    })
    const res = await fetch(
      `https://auctions.yahoo.co.jp/closedsearch/closedsearch?${params}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(10000),
      }
    )
    if (!res.ok) return null
    const html = await res.text()

    // Yahoo!オークションはNext.jsアプリのため価格はHTML本文ではなく
    // __NEXT_DATA__ JSONブロックに格納されている
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    if (!nextDataMatch) return null

    const nextData = JSON.parse(nextDataMatch[1])
    const items: Array<{ price?: number; title?: string }> =
      nextData?.props?.pageProps?.initialState?.search?.items?.listing?.items ?? []

    const prices: number[] = []
    for (const item of items) {
      const price = item.price
      const title = item.title ?? ''
      if (price && PRICE_MIN <= price && price <= PRICE_MAX && isRelevant(keyword, title) && isSingleItemListing(title, target.grade, target.itemName, target.ctx)) {
        prices.push(price)
      }
    }

    if (prices.length === 0) return null
    const median = calcMedian(prices)
    return { min: median, max: median }
  } catch {
    return null
  }
}

// ─── ユーティリティ ─────────────────────────────────────────────────────────

function calcMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid]
}

function isFresh(updatedAt: string | null | undefined): boolean {
  if (!updatedAt) return false
  return (Date.now() - new Date(updatedAt).getTime()) / 36e5 < CACHE_TTL_HOURS
}

// ─── フォールバック付き取得 ─────────────────────────────────────────────────

async function fetchStablePriceWithFallback(keywords: string[], target: Target): Promise<number | null> {
  for (const kw of keywords) {
    const price = await fetchYahooShoppingPrice(kw, target)
    if (price !== null) return price
  }
  return null
}

async function fetchAuctionRangeWithFallback(keywords: string[], target: Target): Promise<AuctionRange | null> {
  for (const kw of keywords) {
    const range = await fetchYahooAuctionClosedRange(kw, target)
    if (range !== null) return range
  }
  return null
}

// ─── Route Handler ──────────────────────────────────────────────────────────

export async function GET(req: NextRequest) {
  const kujiId = req.nextUrl.searchParams.get('kuji_id')
  if (!kujiId) return NextResponse.json({ error: 'missing kuji_id' }, { status: 400 })

  const { data: kuji } = await supabase
    .from('kuji')
    .select('title, release_at')
    .eq('id', kujiId)
    .single()

  const kujiTitle = kuji?.title ?? ''
  const today = todayJst()
  // 発売前のくじは相場の記録に書かない（毎日の自動更新と同じ）。発売前に賞の名前が変わると、
  // 記録が残った古い賞を消せなくなるため。
  const released = !!kuji?.release_at && String(kuji.release_at).slice(0, 10) <= today

  const { data: prizes } = await supabase
    .from('prizes')
    .select('id, name, grade, market_price, market_price_updated_at, market_price_checked_at, auction_price_min, auction_price_max, auction_price_updated_at, auction_price_checked_at')
    .eq('kuji_id', kujiId)
    .order('sort_order')

  if (!prizes) return NextResponse.json({ prices: [] })
  const ctx: ListingContext = { siblings: prizes.map(p => ({ grade: p.grade ?? '', itemName: extractItemName(p.name) })), kujiTitle }

  // *_checked_at は最後に取りに行った時刻（取れなかったときも書く）、*_updated_at は値が取れた時刻。
  // 6 時間以内に両方とも取りに行っていれば、取れなかった賞も含めて取り直さずに返す（開くたびにヤフオクへ行かないため）。
  // checked_at が入る前の行は、取得日で代わりにする。
  const triedRecently = (checkedAt: string | null, updatedAt: string | null) => isFresh(checkedAt ?? updatedAt)
  const allFresh = prizes.every(p =>
    triedRecently(p.market_price_checked_at, p.market_price_updated_at) &&
    triedRecently(p.auction_price_checked_at, p.auction_price_updated_at)
  )
  if (allFresh) {
    return NextResponse.json({
      prices: prizes.map(p => ({
        id: p.id,
        stable_price: p.market_price,
        auction_min: p.auction_price_min,
        auction_max: p.auction_price_max,
      })),
      cached: true,
    })
  }

  // 要更新の賞を並列処理
  const now = new Date().toISOString()
  const results = await Promise.allSettled(
    prizes.map(async prize => {
      const keywords = buildKeywords(prize.name, kujiTitle, prize.grade)
      const target = { grade: prize.grade ?? '', itemName: extractItemName(prize.name), ctx }

      const stableNeedsUpdate = !triedRecently(prize.market_price_checked_at, prize.market_price_updated_at)
      const auctionNeedsUpdate = !triedRecently(prize.auction_price_checked_at, prize.auction_price_updated_at)

      // 安定価格（Yahoo Shopping）とヤフオク落札範囲を並列取得
      const [newStable, newAuction] = await Promise.all([
        stableNeedsUpdate ? fetchStablePriceWithFallback(keywords, target) : Promise.resolve(null),
        auctionNeedsUpdate ? fetchAuctionRangeWithFallback(keywords, target) : Promise.resolve(null),
      ])

      // DB更新。値と取得日は、取れたときだけ書く（nullで既存データを消さない）。
      // 取れなかったのに取得日を今日にすると、古い値が新しい日付でページに出る（2026-11-28 に見つけたバグ）。
      const updates: Record<string, unknown> = {}
      if (stableNeedsUpdate) {
        updates.market_price_checked_at = now
        if (newStable !== null) {
          updates.market_price = newStable
          updates.market_price_updated_at = now
        }
      }
      if (auctionNeedsUpdate) {
        updates.auction_price_checked_at = now
        if (newAuction !== null) {
          updates.auction_price_min = newAuction.min
          updates.auction_price_max = newAuction.max
          updates.auction_price_updated_at = now
        }
      }
      if (Object.keys(updates).length > 0) {
        await supabase.from('prizes').update(updates).eq('id', prize.id)
      }

      // 取り直した落札の値を、毎日の自動更新と同じく相場の記録にも残す（同じ日の2件目は無視）。
      // 取り直した賞は自動更新の後回しになるので、ここで書かないと、よく開かれるくじほど記録が抜ける。
      if (newAuction !== null && released) {
        const { error: historyError } = await supabase.from('price_history').upsert(
          { prize_id: prize.id, price: newAuction.min, recorded_at: today },
          { onConflict: 'prize_id,recorded_at', ignoreDuplicates: true }
        )
        if (historyError) {
          console.error(`price_history upsert failed (prize_id=${prize.id}):`, historyError.message)
        }
      }

      return {
        id: prize.id,
        stable_price: newStable ?? prize.market_price,
        auction_min: newAuction?.min ?? prize.auction_price_min,
        auction_max: newAuction?.max ?? prize.auction_price_max,
      }
    })
  )

  const response = results.map(r =>
    r.status === 'fulfilled' ? r.value : null
  ).filter(Boolean)

  return NextResponse.json({ prices: response, cached: false })
}
