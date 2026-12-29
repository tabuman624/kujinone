// 毎晩の落札の相場の取得（2026-12-30、app/api/cron/update-prices/route.ts から移した）。
// ふだんは GitHub Actions（.github/workflows/update-prices.yml → scripts/update-prices.mts）から、1件ずつ間を空けて動かす。
// Vercel の Cron から5件同時に取りに行くと、毎晩約50賞でヤフオクに弾かれて止まっていたため（Actions から1件ずつ2秒空けると207回でエラー0）。
// Vercel のルートは、手動で動かすとき・Actions が使えないときの予備として残してある。
// このファイルは Next.js に頼らない（Actions から tsx で読むため）。Supabase のクライアントは呼び出し側が渡す。
import type { SupabaseClient } from '@supabase/supabase-js'
import { resaleBaseTitle } from './resale'
import { todayJst, weekdayOf } from './jst'
import { buildHappyKeywords, buildKeywords, extractItemName, happyKujiWords, isRelevant, isSingleHappyListing, isSingleItemListing, type SiblingPrize } from './priceMatch'
import { happyItemName } from './searchKeyword'
import { TOP_GRADES } from './oldKuji'
import { HAPPY_BRAND } from './brands'

// 'YYYY-MM-DD' に日数を足す（日付だけを扱うのでUTCで計算してよい）
function addDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10)
}

// runUpdatePrices で、呼び出し側のクライアントと取りに行く速さを入れる（1回の実行で1つ）
let supabase: SupabaseClient
let concurrency = 5 // 同時に取りに行く賞の数
let gapMs = 0       // ヤフオクへのリクエストの間（ミリ秒）

export type UpdatePricesOptions = {
  concurrency: number
  gapMs: number
  where: string // 'github-actions' / 'vercel'（cron_runs に残す）
  snapshotViews: boolean // 閲覧数の毎日の記録も書くか（snapshotKujiViews のコメント）
}

const sleep = (ms: number) => new Promise(resolve => setTimeout(resolve, ms))

const PRICE_MIN = 500
const PRICE_MAX = 200_000
const MID_KUJI_BATCH_SIZE = 20  // 発売8〜30日のくじの毎日ローテーション件数（タイムアウト対策。対象プール約150件を1〜2週間で一巡する想定）
const OLD_KUJI_BATCH_SIZE = 15  // 発売31〜90日のくじの土曜ローテーション件数（タイムアウト対策）
const RESALE_LOOKAHEAD_DAYS = 45      // 発売がこの日数以内の再販売のくじについて、元のくじの相場を取り直す
const RESALE_ORIGINAL_BATCH_SIZE = 12 // ④の1日あたりの件数（タイムアウト対策。元のくじ2件＝約23賞なら2日で一巡）
const POPULAR_VIEWS_WINDOW_DAYS = 14 // ⑤で「よく見られている」を数える期間
const POPULAR_MIN_VIEWS = 10          // ⑤の対象にする、期間内の閲覧数の下限
const POPULAR_KUJI_COUNT = 5          // ⑤の対象にするくじの数（閲覧数の多い順）
const POPULAR_BATCH_SIZE = 12         // ⑤の1日あたりの件数（タイムアウト対策。5くじ×約10賞なら4〜5日で一巡）
const STALE_VIEWS_WINDOW_DAYS = 30    // ⑥で「見られている」を数える期間
const STALE_MIN_VIEWS = 1             // ⑥の対象にする、期間内の閲覧数の下限
const STALE_INTERVAL_DAYS = 30        // ⑥で同じ賞を取り直す間隔
const STALE_BATCH_SIZE = 15           // ⑥の1日あたりの件数（約115くじ×約4賞÷30日。タイムアウト対策）
const YAHOO_TIMEOUT_MS = 10_000  // 計算ページの取り直し（app/api/market-price）と同じ
const YAHOO_STOP_AFTER_ERRORS = 10 // 取りに行けない（HTTPのエラー・時間切れなど）が続いたら、その夜はヤフオクに行くのをやめる
const HAPPY_MID_BATCH_SIZE = 10  // ⑦ Happyくじの発売8〜30日の毎日ローテーション件数（月に1〜2本×約11賞なので、3〜4日で一巡）
const HAPPY_OLD_BATCH_SIZE = 25  // ⑦ Happyくじの発売31〜90日の土曜ローテーション件数（12/27 で約50賞。2回の土曜で一巡）
const HAPPY_STALE_WITHIN_DAYS = 365 // ⑦ Happyくじは発売から1年まで相場を取り直す（app/lib/otherKuji.ts の isIndexable と合わせる）
const HAPPY_STALE_INTERVAL_DAYS = 30 // ⑦ 発売91〜365日の賞を取り直す間隔（相場は60日で古い扱いになるので、その前に取り直す）
const HAPPY_STALE_BATCH_SIZE = 6     // ⑦ 発売91〜365日の1日あたりの件数（12/28 で12本・130賞。月1〜2本ずつ増えて約150賞になっても、30日の間隔＋25日で一巡し、60日より前に取り直せる）

// ─── ユーティリティ ──────────────────────────────────────────────────────────

function calcMedian(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  return sorted.length % 2 === 0
    ? Math.round((sorted[mid - 1] + sorted[mid]) / 2)
    : sorted[mid]
}

// ヤフオクへのアクセスの結果を、その夜の分だけ数える（2026-12-27）。
// 12/22 から毎晩の取得の多くが取れなくなったが、理由を残していなかったので、弾かれたのか、時間切れか、
// 合う出品が無かったのかを区別できなかった。結果の JSON とログに出す。
type YahooRun = {
  requests: number
  ok: number
  noMatch: number
  errors: Record<string, number>
  consecutiveErrors: number
  stopped: boolean
  skipped: number
  // 何件目・始めてから何ミリ秒で止まったか、最初の数件のエラーの中身（2026-12-30、cron_runs に残す）
  startedAt: number
  stoppedAt: { requests: number; elapsedMs: number } | null
  errorSamples: { n: number; ms: number; reason: string; detail?: string }[]
}

const YAHOO_ERROR_SAMPLES = 5

function newYahooRun(): YahooRun {
  return { requests: 0, ok: 0, noMatch: 0, errors: {}, consecutiveErrors: 0, stopped: false, skipped: 0, startedAt: Date.now(), stoppedAt: null, errorSamples: [] }
}

// ok＝値が取れた、no_match＝ページは返ったが合う出品が無かった、error＝取りに行けなかった（理由つき）
type AuctionResult = { kind: 'ok'; price: number } | { kind: 'no_match' } | { kind: 'error'; reason: string }

function recordError(run: YahooRun, reason: string, detail?: string): AuctionResult {
  run.errors[reason] = (run.errors[reason] ?? 0) + 1
  run.consecutiveErrors++
  const elapsedMs = Date.now() - run.startedAt
  if (run.errorSamples.length < YAHOO_ERROR_SAMPLES) run.errorSamples.push({ n: run.requests, ms: elapsedMs, reason, ...(detail ? { detail } : {}) })
  if (run.consecutiveErrors >= YAHOO_STOP_AFTER_ERRORS && !run.stopped) {
    run.stopped = true
    run.stoppedAt = { requests: run.requests, elapsedMs }
  }
  return { kind: 'error', reason }
}

// accept：その出品を相場に入れるか（一番くじは isSingleItemListing、Happyくじは isSingleHappyListing）
async function fetchAuctionMedian(keyword: string, accept: (title: string) => boolean, run: YahooRun): Promise<AuctionResult> {
  if (run.stopped) {
    run.skipped++
    return { kind: 'error', reason: 'skipped' }
  }
  if (gapMs > 0 && run.requests > 0) await sleep(gapMs)
  run.requests++
  try {
    const params = new URLSearchParams({ p: keyword, n: '20', s1: 'end', o1: 'd' })
    const res = await fetch(
      `https://auctions.yahoo.co.jp/closedsearch/closedsearch?${params}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        },
        signal: AbortSignal.timeout(YAHOO_TIMEOUT_MS),
      }
    )
    if (!res.ok) {
      const retryAfter = res.headers.get('retry-after')
      return recordError(run, `http_${res.status}`, retryAfter ? `retry-after ${retryAfter}` : undefined)
    }
    const html = await res.text()
    const nextDataMatch = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    // 検索結果のページの形ではない（混雑時の案内や確認のページなど）。どんなページだったかを、題名と長さで残す
    if (!nextDataMatch) {
      const pageTitle = html.match(/<title[^>]*>([^<]*)<\/title>/)?.[1]?.trim().slice(0, 80) ?? ''
      return recordError(run, 'no_next_data', `title=${pageTitle} len=${html.length}`)
    }
    const nextData = JSON.parse(nextDataMatch[1])
    const items: Array<{ price?: number; title?: string }> =
      nextData?.props?.pageProps?.initialState?.search?.items?.listing?.items ?? []
    run.consecutiveErrors = 0
    const prices: number[] = []
    for (const item of items) {
      const title = item.title ?? ''
      if (item.price && PRICE_MIN <= item.price && item.price <= PRICE_MAX && isRelevant(keyword, title) && accept(title)) {
        prices.push(item.price)
      }
    }
    if (prices.length === 0) {
      run.noMatch++
      return { kind: 'no_match' }
    }
    run.ok++
    return { kind: 'ok', price: calcMedian(prices) }
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    const isTimeout = name === 'TimeoutError' || name === 'AbortError'
    return recordError(run, isTimeout ? 'timeout' : 'exception', isTimeout ? undefined : (e instanceof Error ? e.message : String(e)).slice(0, 80))
  }
}

// ─── 1景品を処理（価格取得→DB更新→履歴記録） ────────────────────────────────

type ProcessResult = { status: 'updated_peak' | 'recorded' | 'no_data' | 'fetch_error'; historyError: string | null }

async function processPrize(
  prize: { id: number; name: string; grade: string; kuji_id: number; auction_price_peak: number | null },
  kujiTitleMap: Record<number, string>,
  siblingMap: Record<number, SiblingPrize[]>,
  todayStr: string,
  nowIso: string,
  run: YahooRun,
): Promise<ProcessResult> {
  const kujiTitle = kujiTitleMap[prize.kuji_id] ?? ''
  const keywords = buildKeywords(prize.name, kujiTitle, prize.grade)
  const grade = prize.grade ?? ''
  const itemName = extractItemName(prize.name)
  const ctx = { siblings: siblingMap[prize.kuji_id] ?? [], kujiTitle }
  const accept = (title: string) => isSingleItemListing(title, grade, itemName, ctx)

  let currentPrice: number | null = null
  let fetchFailed = false
  for (const kw of keywords) {
    const result = await fetchAuctionMedian(kw, accept, run)
    if (result.kind === 'ok') { currentPrice = result.price; break }
    if (result.kind === 'error') fetchFailed = true
  }

  // 取りに行けなかった（HTTPのエラー・時間切れなど）ときは、何も書かない（2026-12-27）。
  // 「試した時刻」を書くと、次に取り直すのが後回しになる（⑥なら30日後）。書かなければ、次の夜も先頭で試す。
  if (currentPrice === null && fetchFailed) {
    return { status: 'fetch_error', historyError: null }
  }

  // 合う出品が無かったときは「試した時刻」だけを書く。書かないと、取れない賞がいつまでも一番古いままで、
  // ②〜⑥の取り直しの枠を毎日使ってしまう（順番は auction_price_checked_at の古い順）。
  if (currentPrice === null) {
    await supabase.from('prizes').update({ auction_price_checked_at: nowIso }).eq('id', prize.id)
    return { status: 'no_data', historyError: null }
  }

  // prizes テーブルを更新
  const updates: Record<string, unknown> = {
    auction_price_min: currentPrice,
    auction_price_max: currentPrice,
    auction_price_updated_at: nowIso,
    auction_price_checked_at: nowIso,
  }
  // 最高値は上がった時だけ更新
  let peakUpdated = false
  if (!prize.auction_price_peak || currentPrice > prize.auction_price_peak) {
    updates.auction_price_peak = currentPrice
    peakUpdated = true
  }
  await supabase.from('prizes').update(updates).eq('id', prize.id)

  // price_history に記録（同日の重複はupsertで無視）。
  // 以前はここのerrorを一切見ておらず、書き込みが数ヶ月ずっと失敗していても
  // Cronのレスポンスは正常に見えてしまっていた。
  const { error: historyError } = await supabase.from('price_history').upsert(
    { prize_id: prize.id, price: currentPrice, recorded_at: todayStr },
    { onConflict: 'prize_id,recorded_at', ignoreDuplicates: true }
  )
  if (historyError) {
    console.error(`price_history upsert failed (prize_id=${prize.id}):`, historyError.message)
  }

  return { status: peakUpdated ? 'updated_peak' : 'recorded', historyError: historyError?.message ?? null }
}

// ─── Happyくじの1つの賞（2026-12-27） ────────────────────────────────────────
// 一番くじの processPrize と同じ流れ。書くのは other_prizes の相場の3つの列だけ
// （最高値の列と price_history は一番くじの表にしか無い。相場の上げ下げを出すときに足す）。

type HappyPrize = { id: number; name: string; grade: string; other_kuji_id: number }

// kujiMap：くじの名前と、出品の確かめに使うくじの名前の言葉（happyKujiWords）
type HappyKujiInfo = { title: string; words: string[] }

async function processHappyPrize(prize: HappyPrize, kujiMap: Record<number, HappyKujiInfo>, nowIso: string, run: YahooRun): Promise<'recorded' | 'no_data' | 'fetch_error'> {
  const kuji = kujiMap[prize.other_kuji_id]
  const keywords = buildHappyKeywords(prize.name, kuji?.title ?? '', prize.grade)
  const itemName = happyItemName(prize.name)
  const accept = (title: string) => isSingleHappyListing(title, prize.grade, itemName, kuji?.words ?? [])

  let currentPrice: number | null = null
  let fetchFailed = false
  for (const kw of keywords) {
    const result = await fetchAuctionMedian(kw, accept, run)
    if (result.kind === 'ok') { currentPrice = result.price; break }
    if (result.kind === 'error') fetchFailed = true
  }
  // 取りに行けなかったときは何も書かない・合う出品が無かったときは「試した時刻」だけ書く（processPrize と同じ理由）
  if (currentPrice === null && fetchFailed) return 'fetch_error'
  if (currentPrice === null) {
    await supabase.from('other_prizes').update({ auction_price_checked_at: nowIso }).eq('id', prize.id)
    return 'no_data'
  }
  await supabase
    .from('other_prizes')
    .update({ auction_price: currentPrice, auction_price_updated_at: nowIso, auction_price_checked_at: nowIso })
    .eq('id', prize.id)
  return 'recorded'
}

async function processHappyBatch(prizes: HappyPrize[], kujiMap: Record<number, HappyKujiInfo>, nowIso: string, run: YahooRun): Promise<number> {
  for (let i = 0; i < prizes.length; i += concurrency) {
    await Promise.allSettled(prizes.slice(i, i + concurrency).map(p => processHappyPrize(p, kujiMap, nowIso, run)))
  }
  return prizes.length
}

// ─── 並列バッチ処理 ──────────────────────────────────────────────────────────

// 同じくじの賞（等級と賞の名前）。出品がどの賞のものかを、ほかの賞とくらべて確かめるのに使う（2026-12-28）。
// 読めなかったときは空のまま（くらべないだけで、相場は取れる）
async function loadSiblings(kujiIds: number[]): Promise<Record<number, SiblingPrize[]>> {
  const map: Record<number, SiblingPrize[]> = {}
  const ids = [...new Set(kujiIds)]
  for (let i = 0; i < ids.length; i += 50) {
    const { data } = await supabase.from('prizes').select('kuji_id, grade, name').in('kuji_id', ids.slice(i, i + 50))
    for (const p of data ?? []) (map[p.kuji_id] ??= []).push({ grade: p.grade ?? '', itemName: extractItemName(p.name) })
  }
  return map
}

async function processBatch(
  prizes: Array<{ id: number; name: string; grade: string; kuji_id: number; auction_price_peak: number | null }>,
  kujiTitleMap: Record<number, string>,
  todayStr: string,
  nowIso: string,
  run: YahooRun,
): Promise<{ scanned: number; peakUpdated: number; historyErrors: number; firstHistoryError: string | null }> {
  let peakUpdated = 0
  let historyErrors = 0
  let firstHistoryError: string | null = null
  const siblingMap = await loadSiblings(prizes.map(p => p.kuji_id))
  for (let i = 0; i < prizes.length; i += concurrency) {
    const chunk = prizes.slice(i, i + concurrency)
    const results = await Promise.allSettled(
      chunk.map(p => processPrize(p, kujiTitleMap, siblingMap, todayStr, nowIso, run))
    )
    for (const r of results) {
      if (r.status !== 'fulfilled') continue
      if (r.value.status === 'updated_peak') peakUpdated++
      if (r.value.historyError) {
        historyErrors++
        firstHistoryError ??= r.value.historyError
      }
    }
  }
  return { scanned: prizes.length, peakUpdated, historyErrors, firstHistoryError }
}

// ─── kuji_views の日次スナップショット ───────────────────────────────────────
// 「注目急上昇」判定に使う伸び率を計算するには時系列データが要る。kuji_views は
// 累積カウンタのみでタイムスタンプを持たないため、毎日この時点の値を
// kuji_views_daily にコピーしておく（同日の重複はupsertで無視）。
// kuji_views_daily テーブルが未作成の環境でも他の処理に影響しないよう、
// エラーはログのみに留める。
// 2026-12-30 から、ふだんは Vercel の Cron（/api/cron/snapshot-views、毎日22時台）が書く。記録は毎日決まった時間の
// 1行を前提に日付で引いている（トップの「この7日間」、下の⑤⑥）ので、時間がずれる Actions の相場の取得からは書かない。

export async function snapshotKujiViews(client: SupabaseClient, todayStr: string): Promise<{ snapshotted: number; error: string | null }> {
  const { data: views, error: fetchError } = await client.from('kuji_views').select('kuji_id, view_count')
  if (fetchError || !views?.length) return { snapshotted: 0, error: fetchError?.message ?? null }

  const rows = views.map(v => ({ kuji_id: v.kuji_id, view_count: v.view_count, recorded_at: todayStr }))
  const { error } = await client.from('kuji_views_daily').upsert(rows, { onConflict: 'kuji_id,recorded_at', ignoreDuplicates: true })
  if (error) {
    console.error('kuji_views_daily upsert failed:', error.message)
    return { snapshotted: 0, error: error.message }
  }
  return { snapshotted: rows.length, error: null }
}

// ─── 毎晩の結果を残す ─────────────────────────────────────────────────────────
// Vercel の Hobby ではログが1時間で消え、ヤフオクで取れなかった理由を後から確かめられなかった（2026-12-30）。
// 結果の JSON を cron_runs に1行ずつ残す。表が無いときや書けなかったときは、ログに出すだけで、ほかの処理は止めない。

async function saveRunSummary(job: string, summary: Record<string, unknown>): Promise<string | null> {
  const { error } = await supabase.from('cron_runs').insert({ job, summary })
  if (error) {
    console.error('cron_runs insert failed:', error.message)
    return error.message
  }
  return null
}

// ─── 本体 ────────────────────────────────────────────────────────────────────

export async function runUpdatePrices(client: SupabaseClient, opts: UpdatePricesOptions) {
  supabase = client
  concurrency = Math.max(1, opts.concurrency)
  gapMs = Math.max(0, opts.gapMs)

  // 日付は日本時間で数える（ページの発売日の判定と同じ）。
  // 夜に動かすのは、発売日の夜に最初の相場を取り、0時台の revalidate-changed で翌日0時から出すため（2026-11-15）。
  // Actions は予定より遅れて0時を過ぎることがあるので、そのときはワークフローの最後でページを更新する（update-prices.yml）。
  const todayStr = todayJst()
  const nowIso = new Date().toISOString()
  const isSaturday = weekdayOf(todayStr) === 6

  // 日付境界を計算
  const day7Str = addDays(todayStr, -7)
  const day30Str = addDays(todayStr, -30)
  const day90Str = addDays(todayStr, -90)

  const stats = { newKuji: 0, midKuji: 0, oldKuji: 0, resaleOriginal: 0, popularOld: 0, staleTop: 0, happy: 0, peakUpdated: 0, historyErrors: 0 }
  let firstHistoryError: string | null = null
  const yahoo = newYahooRun()

  // ── ① 発売7日以内のくじ（毎日計測） ────────────────────────────────────────
  // 上限(.lte)が無いと未発売の全くじ(数ヶ月先まで)が対象になってしまい、発売前の
  // price_historyがprizesのFK参照を生んでscrape_and_register.pyのdelete-then-insert
  // を永久にブロックする(2026-10-06 Oupas監査で特定、[[kujinone-prizes-upsert-future]])。
  const { data: newKujiList } = await supabase
    .from('kuji')
    .select('id, title')
    .eq('is_active', true)
    .gte('release_at', day7Str)
    .lte('release_at', todayStr)

  if (newKujiList?.length) {
    const kujiTitleMap = Object.fromEntries(newKujiList.map(k => [k.id, k.title as string]))
    const { data: newPrizes } = await supabase
      .from('prizes')
      .select('id, name, grade, kuji_id, auction_price_peak')
      .in('kuji_id', newKujiList.map(k => k.id))

    if (newPrizes?.length) {
      const result = await processBatch(newPrizes, kujiTitleMap, todayStr, nowIso, yahoo)
      stats.newKuji = result.scanned
      stats.peakUpdated += result.peakUpdated
      stats.historyErrors += result.historyErrors
      firstHistoryError ??= result.firstHistoryError
    }
  }

  // ── ② 発売8〜30日のくじ（毎日・ローテーション） ─────────────────────────────
  // 直近の相場推移グラフ(/blog/ichiban-kuji-price-drop)の材料として、発売1週間を
  // 過ぎた後も当面は値動きを追えるようにする枠。対象プールは約150件なので、
  // 毎日MID_KUJI_BATCH_SIZE件ずつ回せば1〜2週間で一巡する。
  const { data: midKujiList } = await supabase
    .from('kuji')
    .select('id, title')
    .eq('is_active', true)
    .gte('release_at', day30Str)
    .lt('release_at', day7Str)

  if (midKujiList?.length) {
    const kujiTitleMap = Object.fromEntries(midKujiList.map(k => [k.id, k.title as string]))
    const { data: midPrizes } = await supabase
      .from('prizes')
      .select('id, name, grade, kuji_id, auction_price_peak')
      .in('kuji_id', midKujiList.map(k => k.id))
      .order('auction_price_checked_at', { ascending: true, nullsFirst: true })
      .order('auction_price_updated_at', { ascending: true, nullsFirst: true })
      .limit(MID_KUJI_BATCH_SIZE)

    if (midPrizes?.length) {
      const result = await processBatch(midPrizes, kujiTitleMap, todayStr, nowIso, yahoo)
      stats.midKuji = result.scanned
      stats.peakUpdated += result.peakUpdated
      stats.historyErrors += result.historyErrors
      firstHistoryError ??= result.firstHistoryError
    }
  }

  // ── ③ 発売31〜90日のくじ（土曜のみ・ローテーション） ────────────────────────
  // サイト全体の相場表示（最高値ランキング等）を古くしすぎないための枠。
  if (isSaturday) {
    const { data: oldKujiList } = await supabase
      .from('kuji')
      .select('id, title')
      .eq('is_active', true)
      .gte('release_at', day90Str)
      .lt('release_at', day30Str)

    if (oldKujiList?.length) {
      const kujiTitleMap = Object.fromEntries(oldKujiList.map(k => [k.id, k.title as string]))
      const { data: oldPrizes } = await supabase
        .from('prizes')
        .select('id, name, grade, kuji_id, auction_price_peak')
        .in('kuji_id', oldKujiList.map(k => k.id))
        .order('auction_price_checked_at', { ascending: true, nullsFirst: true })
        .order('auction_price_updated_at', { ascending: true, nullsFirst: true })
        .limit(OLD_KUJI_BATCH_SIZE)

      if (oldPrizes?.length) {
        const result = await processBatch(oldPrizes, kujiTitleMap, todayStr, nowIso, yahoo)
        stats.oldKuji = result.scanned
        stats.peakUpdated += result.peakUpdated
        stats.historyErrors += result.historyErrors
        firstHistoryError ??= result.firstHistoryError
      }
    }
  }

  // ── ④ 発売が近い再販売のくじの、元のくじ（毎日・ローテーション） ─────────────
  // 再販売のくじのページに、発売前から「初回販売の相場」を出すため（app/kuji/[id]/MarketSummary.tsx）。
  // 元のくじは発売から90日を過ぎて①〜③の対象外になっていることが多いので、ここで取り直す。
  // 再販売のくじ自身は発売前なので取らない（①のコメントの理由）。
  const { data: resaleList } = await supabase
    .from('kuji')
    .select('title')
    .eq('is_active', true)
    .like('title', '%再販売%')
    .gt('release_at', todayStr)
    .lte('release_at', addDays(todayStr, RESALE_LOOKAHEAD_DAYS))
  const baseTitles = [...new Set((resaleList ?? []).map(k => resaleBaseTitle(k.title as string)).filter((t): t is string => !!t))]

  if (baseTitles.length) {
    const { data: originalList } = await supabase
      .from('kuji')
      .select('id, title')
      .in('title', baseTitles)
      .lte('release_at', todayStr)

    if (originalList?.length) {
      const kujiTitleMap = Object.fromEntries(originalList.map(k => [k.id, k.title as string]))
      const { data: originalPrizes } = await supabase
        .from('prizes')
        .select('id, name, grade, kuji_id, auction_price_peak')
        .in('kuji_id', originalList.map(k => k.id))
        .order('auction_price_checked_at', { ascending: true, nullsFirst: true })
        .order('auction_price_updated_at', { ascending: true, nullsFirst: true })
        .limit(RESALE_ORIGINAL_BATCH_SIZE)

      if (originalPrizes?.length) {
        const result = await processBatch(originalPrizes, kujiTitleMap, todayStr, nowIso, yahoo)
        stats.resaleOriginal = result.scanned
        stats.peakUpdated += result.peakUpdated
        stats.historyErrors += result.historyErrors
        firstHistoryError ??= result.firstHistoryError
      }
    }
  }

  // ── ⑤ よく見られている、発売31日以上のくじ（毎日・ローテーション） ─────────────
  // ②が終わると相場の更新は③（土曜に15件だけ）になり、当たりのくじでもやがて相場が60日を超えて
  // くじページの「相場のまとめ」とメルカリのボタンが消える。アフィリエイトのクリックは当たりのくじに集中するので
  // （キン肉マン 超人血盟軍など、2026-11）、直近の閲覧が多いくじだけは毎日少しずつ取り直す。
  // 閲覧数は kuji_views_daily（累積の閲覧数の毎日の記録）の差で数える。
  const viewsFrom = addDays(todayStr, -POPULAR_VIEWS_WINDOW_DAYS)
  const { data: viewRows } = await supabase
    .from('kuji_views_daily')
    .select('kuji_id, view_count, recorded_at')
    .in('recorded_at', [viewsFrom, addDays(todayStr, -1)])
  if (viewRows?.length) {
    const startViews = new Map<number, number>()
    const endViews = new Map<number, number>()
    for (const r of viewRows) {
      const target = String(r.recorded_at).slice(0, 10) === viewsFrom ? startViews : endViews
      target.set(r.kuji_id as number, r.view_count as number)
    }
    const recentViews = new Map<number, number>()
    for (const [id, end] of endViews) {
      const start = startViews.get(id)
      if (start != null && end - start >= POPULAR_MIN_VIEWS) recentViews.set(id, end - start)
    }
    if (recentViews.size) {
      const { data: popularList } = await supabase
        .from('kuji')
        .select('id, title')
        .eq('is_active', true)
        .lt('release_at', day30Str)
        .in('id', [...recentViews.keys()])
      const top = (popularList ?? [])
        .sort((a, b) => (recentViews.get(b.id) ?? 0) - (recentViews.get(a.id) ?? 0))
        .slice(0, POPULAR_KUJI_COUNT)
      if (top.length) {
        const kujiTitleMap = Object.fromEntries(top.map(k => [k.id, k.title as string]))
        const { data: popularPrizes } = await supabase
          .from('prizes')
          .select('id, name, grade, kuji_id, auction_price_peak')
          .in('kuji_id', top.map(k => k.id))
          .order('auction_price_checked_at', { ascending: true, nullsFirst: true })
          .order('auction_price_updated_at', { ascending: true, nullsFirst: true })
          .limit(POPULAR_BATCH_SIZE)

        if (popularPrizes?.length) {
          const result = await processBatch(popularPrizes, kujiTitleMap, todayStr, nowIso, yahoo)
          stats.popularOld = result.scanned
          stats.peakUpdated += result.peakUpdated
          stats.historyErrors += result.historyErrors
          firstHistoryError ??= result.firstHistoryError
        }
      }
    }
  }

  // ── ⑥ 発売91日以上で、直近30日に見られたくじの上位の賞（毎日・ローテーション、約1か月で一巡） ──
  // 発売から60日を超えたくじのページは、上に「いまの相場」を出し、タイトルに相場の月を入れる（app/lib/oldKuji.ts）。
  // 発売から90日を過ぎると①〜③の対象から外れ、相場が60日を超えて消えていくので、ここで取り直す。
  // 全部の賞だと1日約40賞になり、タイムアウトとヤフオクへのアクセスが増えすぎるため、上位の賞（A〜C賞・ラストワン賞）に絞る。
  // 閲覧数は⑤と同じく kuji_views_daily の差で数える。
  const staleFrom = addDays(todayStr, -STALE_VIEWS_WINDOW_DAYS)
  const { data: staleViewRows } = await supabase
    .from('kuji_views_daily')
    .select('kuji_id, view_count, recorded_at')
    .in('recorded_at', [staleFrom, addDays(todayStr, -1)])
  if (staleViewRows?.length) {
    const startViews = new Map<number, number>()
    const endViews = new Map<number, number>()
    for (const r of staleViewRows) {
      const target = String(r.recorded_at).slice(0, 10) === staleFrom ? startViews : endViews
      target.set(r.kuji_id as number, r.view_count as number)
    }
    const viewedIds = [...endViews]
      .filter(([id, end]) => end - (startViews.get(id) ?? end) >= STALE_MIN_VIEWS)
      .map(([id]) => id)
    if (viewedIds.length) {
      const { data: staleKuji } = await supabase
        .from('kuji')
        .select('id, title')
        .eq('is_active', true)
        .lt('release_at', day90Str)
        .in('id', viewedIds)
      if (staleKuji?.length) {
        const kujiTitleMap = Object.fromEntries(staleKuji.map(k => [k.id, k.title as string]))
        const { data: stalePrizes } = await supabase
          .from('prizes')
          .select('id, name, grade, kuji_id, auction_price_peak')
          .in('kuji_id', staleKuji.map(k => k.id))
          .in('grade', TOP_GRADES)
          .or(`auction_price_checked_at.is.null,auction_price_checked_at.lt.${addDays(todayStr, -STALE_INTERVAL_DAYS)}`)
          .order('auction_price_checked_at', { ascending: true, nullsFirst: true })
          .order('auction_price_updated_at', { ascending: true, nullsFirst: true })
          .limit(STALE_BATCH_SIZE)

        if (stalePrizes?.length) {
          const result = await processBatch(stalePrizes, kujiTitleMap, todayStr, nowIso, yahoo)
          stats.staleTop = result.scanned
          stats.peakUpdated += result.peakUpdated
          stats.historyErrors += result.historyErrors
          firstHistoryError ??= result.firstHistoryError
        }
      }
    }
  }

  // ── ⑦ Happyくじ（2026-12-27） ─────────────────────────────────────────────
  // 一番くじの①〜③と同じ間隔：発売7日以内は毎日すべての賞、8〜30日は毎日ローテーション、31〜90日は土曜にローテーション。
  // 発売91〜365日は、最後に試してから30日たった賞を毎日少しずつ取り直す（2026-12-28）。発売から90日を過ぎたくじは
  // 相場があるときだけ検索に出す（app/lib/otherKuji.ts の isIndexable）ので、相場を古くしないため。
  // 発売前のくじは取らない（①のコメントの理由と同じ）。
  const { data: happyKuji } = await supabase
    .from('other_kuji')
    .select('id, title, series, release_at')
    .eq('brand', HAPPY_BRAND)
    .gte('release_at', addDays(todayStr, -HAPPY_STALE_WITHIN_DAYS))
    .lte('release_at', todayStr)
  if (happyKuji?.length) {
    const kujiMap: Record<number, HappyKujiInfo> = Object.fromEntries(
      happyKuji.map(k => [k.id, { title: k.title as string, words: happyKujiWords(k.title as string, k.series as string | null) }]),
    )
    const idsIn = (from: string, to: string | null) =>
      happyKuji.filter(k => (k.release_at as string) >= from && (to == null || (k.release_at as string) < to)).map(k => k.id as number)
    const staleBefore = new Date(Date.now() - HAPPY_STALE_INTERVAL_DAYS * 86_400_000).toISOString()
    const groups: { ids: number[]; limit: number | null; staleOnly?: boolean }[] = [
      { ids: idsIn(day7Str, null), limit: null }, // 発売7日以内：すべての賞
      { ids: idsIn(day30Str, day7Str), limit: HAPPY_MID_BATCH_SIZE },
      ...(isSaturday ? [{ ids: idsIn(day90Str, day30Str), limit: HAPPY_OLD_BATCH_SIZE }] : []),
      { ids: idsIn(addDays(todayStr, -HAPPY_STALE_WITHIN_DAYS), day90Str), limit: HAPPY_STALE_BATCH_SIZE, staleOnly: true },
    ]
    for (const g of groups) {
      if (g.ids.length === 0) continue
      let q = supabase
        .from('other_prizes')
        .select('id, name, grade, other_kuji_id')
        .in('other_kuji_id', g.ids)
        .order('auction_price_checked_at', { ascending: true, nullsFirst: true })
        .order('auction_price_updated_at', { ascending: true, nullsFirst: true })
      // 発売91〜365日：まだ試していない賞と、最後に試してから30日たった賞だけ
      if (g.staleOnly) q = q.or(`auction_price_checked_at.is.null,auction_price_checked_at.lt.${staleBefore}`)
      if (g.limit != null) q = q.limit(g.limit)
      const { data: happyPrizes } = await q
      if (happyPrizes?.length) stats.happy += await processHappyBatch(happyPrizes as HappyPrize[], kujiMap, nowIso, yahoo)
    }
  }

  if (stats.historyErrors > 0) {
    console.error(`price_historyへの書き込みが${stats.historyErrors}件失敗しました。例: ${firstHistoryError}`)
  }

  const viewSnapshot = opts.snapshotViews ? await snapshotKujiViews(supabase, todayStr) : { snapshotted: 0, error: null }

  // ヤフオクの結果（取れた・合う出品なし・取りに行けなかった理由ごとの数）。ログと cron_runs に出す
  const yahooSummary = {
    requests: yahoo.requests,
    ok: yahoo.ok,
    noMatch: yahoo.noMatch,
    errors: yahoo.errors,
    stopped: yahoo.stopped,
    skipped: yahoo.skipped,
    stoppedAt: yahoo.stoppedAt,
    errorSamples: yahoo.errorSamples,
  }
  if (yahoo.stopped || Object.keys(yahoo.errors).length > 0) {
    console.error('update-prices: ヤフオクに取りに行けないことがありました:', JSON.stringify(yahooSummary))
  }
  const durationMs = Date.now() - yahoo.startedAt
  console.log('update-prices:', JSON.stringify({ date: todayStr, ...stats, durationMs, yahoo: yahooSummary }))
  const runSaveError = await saveRunSummary('update-prices', {
    where: opts.where, concurrency, gapMs, snapshotViews: opts.snapshotViews,
    date: todayStr, isSaturday, ...stats, durationMs, viewSnapshotted: viewSnapshot.snapshotted, viewSnapshotError: viewSnapshot.error, yahoo: yahooSummary,
  })

  return {
    where: opts.where,
    date: todayStr,
    isSaturday,
    newKujiPrizes: stats.newKuji,
    midKujiPrizes: stats.midKuji,
    oldKujiPrizes: stats.oldKuji,
    resaleOriginalPrizes: stats.resaleOriginal,
    popularOldPrizes: stats.popularOld,
    staleTopPrizes: stats.staleTop,
    happyPrizes: stats.happy,
    peakUpdated: stats.peakUpdated,
    historyErrors: stats.historyErrors,
    viewSnapshotted: viewSnapshot.snapshotted,
    viewSnapshotError: viewSnapshot.error,
    durationMs,
    runSaveError,
    yahoo: yahooSummary,
  }
}
