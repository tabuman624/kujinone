import { supabase } from './supabase'
import { todayJst } from './jst'
import { HAPPY_BRAND } from './brands'
import type { CalendarKuji } from './ics'

// 一番くじ以外のくじ（まずは Happyくじ、2026-12-27）。
// 一番くじの kuji / prizes とは別の表（other_kuji / other_prizes）に入れている。
// 一番くじの画面や統計（/data・取扱店・ランキング・X の投稿など）に混ざらないようにするため。
// 取り込みは scripts/scrape_other_kuji.py（毎日の GitHub Actions）。載せるのは事実だけで、説明文は載せない。
// 画像は一番くじと同じ運用（2026-12-27 オーナーが決めた）：URL だけを記録し、公式のサーバーからそのまま表示する（保存しない）。
// 出すのは、くじのページ（/happy/[slug]）、発売スケジュールの「Happyくじ」の枠、作品ページの枠、サイトマップ、カレンダー。
// 仕組みは、できるだけ一番くじと同じにする（2026-12-27 オーナー）。違うところは、わざと分けているもの（表・集計）だけ。

export { HAPPY_BRAND } from './brands'
export const HAPPY_LABEL = 'Happyくじ'
export const HAPPY_MAKER = 'サニーサイドアップ'

export type OtherKuji = {
  id: number
  slug: string
  title: string
  series: string | null
  release_at: string | null
  price: number | null
  stores: string[]
  source_url: string
  image_url: string | null
  updated_at: string
}

export type OtherPrize = {
  id: number
  other_kuji_id: number
  grade: string
  name: string
  kinds: number
  sort_order: number
  image_url: string | null
  auction_price: number | null
  auction_price_updated_at: string | null
}

const KUJI_COLUMNS = 'id, slug, title, series, release_at, price, stores, source_url, image_url, updated_at'

// 古いくじは公式の名前に「Happyくじ」が入っていないことがあるので、題名・説明文・カレンダーでは頭に付ける
export function happyName(title: string): string {
  return title.includes(HAPPY_LABEL) ? title : `${HAPPY_LABEL} ${title}`
}

// 「Happyくじ「ナルミヤキャラクターズ」＜…＞」→「「ナルミヤキャラクターズ」＜…＞」（見出しでは上に「Happyくじ」と小さく出す）
export function displayTitle(title: string): string {
  return title.replace(/^Happyくじ[\s/／]*/, '').trim() || title
}

// 作品ページ（/ip/[slug]）に「◯◯のHappyくじ」の枠を出す作品。other_kuji.series（公式の作品名）で決める。
// くじのねに作品ページがある作品だけ（2026-12 はディズニーだけ）
const SERIES_TO_IP: Record<string, string> = {
  'Disney': 'disney',
  'Disney PIXAR': 'disney',
  'BE@RBRICK Disney PIXAR': 'disney',
  'Disney PIXAR MARVEL STAR WARS': 'disney',
}
export function ipSlugForSeries(series: string | null): string | null {
  return series ? SERIES_TO_IP[series] ?? null : null
}
export function seriesForIp(ipSlug: string): string[] {
  return Object.entries(SERIES_TO_IP).filter(([, s]) => s === ipSlug).map(([name]) => name)
}

// 検索に出すくじ：これから発売（発売日が未定でない）、発売から90日以内、または相場があるもの。
// それより古く相場も無いページは、公式の情報を写しただけで中身が薄いので noindex にする（作品ページなどからは見られる）。
// 2026-12-28 に365日から90日にした。発売から91〜365日のくじは毎晩の取得（update-prices の ⑦）で月に1回相場を取り直すので、
// 相場があれば検索に出し、ヤフオクに出品が無くて取れなければ外れる。90日以内は相場を毎日〜毎週取っている途中なので出す。
// 発売済みなのに賞が0件のページも出さない（一番くじのくじページと同じ。発売前は賞が無くても出す）。
export const INDEX_WITHIN_DAYS = 90
export function isIndexable(
  k: Pick<OtherKuji, 'release_at'>,
  { hasPrice, hasPrizes }: { hasPrice: boolean; hasPrizes: boolean },
  today = todayJst(),
): boolean {
  if (hasPrice) return true
  if (!k.release_at) return false
  if (!hasPrizes && k.release_at <= today) return false
  const days = (Date.parse(today) - Date.parse(k.release_at)) / 86_400_000
  return days <= INDEX_WITHIN_DAYS
}

// スケジュールのカードに出す短い店名（一番くじ側の app/schedule/stores.ts と同じ短い名前にそろえる）と、店の絞り込みのキー
const SHORT_STORE: [RegExp, string, string | null][] = [
  [/^ローソン/, 'ローソン', 'lawson'],
  [/^セブン[-‐－ー]?イレブン/, 'セブン', 'seven'],
  [/^ファミリーマート/, 'ファミマ', 'famima'],
  [/^ミニストップ/, 'ミニストップ', 'ministop'],
  [/^イトーヨーカドー/, 'ヨーカドー', null],
  [/^ゆめタウン/, 'ゆめタウン', null],
  [/オンライン/, 'オンライン', 'online'],
]
export function storeLabel(store: string): string {
  return SHORT_STORE.find(([re]) => re.test(store))?.[1] ?? store
}
export function storeFilterKeysOther(stores: string[]): string[] {
  const keys = new Set<string>()
  for (const s of stores) {
    const key = SHORT_STORE.find(([re]) => re.test(s))?.[2]
    if (key) keys.add(key)
  }
  return [...keys]
}

// 相場は、ヤフオクで売れた値段が60日以内に取れたものだけ出す（一番くじの freshAuctionValue と同じ考え）
export const AUCTION_FRESH_DAYS = 60
export function freshAuction(p: Pick<OtherPrize, 'auction_price' | 'auction_price_updated_at'>, today = todayJst()): number | null {
  if (!p.auction_price || !p.auction_price_updated_at) return null
  const days = (Date.parse(today) - Date.parse(p.auction_price_updated_at.slice(0, 10))) / 86_400_000
  return days <= AUCTION_FRESH_DAYS ? p.auction_price : null
}

// くじだけ（賞なし）。カレンダーに追加するリンク（/happy/[slug]/calendar.ics など）で使う
export async function findHappyKuji(slug: string): Promise<OtherKuji | null> {
  const { data } = await supabase
    .from('other_kuji')
    .select(KUJI_COLUMNS)
    .eq('brand', HAPPY_BRAND)
    .eq('slug', slug)
    .maybeSingle()
  return (data as OtherKuji | null) ?? null
}

export async function getHappyKuji(slug: string): Promise<{ kuji: OtherKuji; prizes: OtherPrize[] } | null> {
  const kuji = await findHappyKuji(slug)
  if (!kuji) return null
  const { data: prizes } = await supabase
    .from('other_prizes')
    .select('id, other_kuji_id, grade, name, kinds, sort_order, image_url, auction_price, auction_price_updated_at')
    .eq('other_kuji_id', kuji.id)
    .order('sort_order', { ascending: true })
  return { kuji, prizes: (prizes ?? []) as OtherPrize[] }
}

// カレンダーの予定に直す（app/lib/ics.ts）。UID は happy-<slug>（一番くじの kuji-<id> とかぶらない）
export function toCalendarKuji(k: OtherKuji & { release_at: string }): CalendarKuji {
  return {
    id: k.id,
    title: happyName(k.title),
    price: k.price,
    release_at: k.release_at,
    available_stores: k.stores,
    updated_at: k.updated_at,
    path: `/happy/${k.slug}`,
    uid: `happy-${k.slug}`,
    linkLabel: 'ラインナップ',
  }
}

// 発売予定のカレンダー（/schedule/calendar.ics）に入れる分。失敗したら投げる（空を返すと、購読している人の予定が消えるため）
export async function listHappyForCalendar(since: string): Promise<CalendarKuji[]> {
  const { data, error } = await supabase
    .from('other_kuji')
    .select(KUJI_COLUMNS)
    .eq('brand', HAPPY_BRAND)
    .gte('release_at', since)
    .order('release_at', { ascending: true })
    .order('id', { ascending: true })
  if (error) throw new Error(`calendar.ics: other_kuji取得に失敗しました: ${error.message}`)
  return ((data ?? []) as OtherKuji[])
    .filter((k): k is OtherKuji & { release_at: string } => k.release_at != null)
    .map(toCalendarKuji)
}

// 一覧用（新しい順）。失敗したときは空にする（ページの描画は止めない）
export async function listHappyKuji(filter: { from?: string; to?: string; series?: string[] } = {}): Promise<OtherKuji[]> {
  let q = supabase.from('other_kuji').select(KUJI_COLUMNS).eq('brand', HAPPY_BRAND)
  if (filter.from) q = q.gte('release_at', filter.from)
  if (filter.to) q = q.lt('release_at', filter.to)
  if (filter.series) q = q.in('series', filter.series)
  const { data, error } = await q.order('release_at', { ascending: false, nullsFirst: false }).order('id', { ascending: false })
  if (error) {
    console.error('listHappyKuji:', error.message)
    return []
  }
  return (data ?? []) as OtherKuji[]
}
