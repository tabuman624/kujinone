import { supabase } from '../../lib/supabase'
import { ipSlugFor, IP_NAMES } from '../../lib/ipGroups'
import { formatPct, type TrendResult } from '../../lib/priceTrend'
import { monthLabel } from '../../lib/jst'
import { resaleBaseTitle } from '../../lib/resale'
import type { PriceSource } from '../../lib/priceFreshness'

// くじページのデータ（同じシリーズの過去弾・最新弾、発売からの日数など）。
// 以前の KujiDataSection.tsx（「このくじのデータ」の欄）から、データの部分だけを残した（2026-12 の作り直し）。
// 取得はid順・並べ替えは安定ソートにして、同じデータなら毎回同じHTMLになるようにしている（ISRの書き込みを増やさないため）。

const PAGE_SIZE = 1000
const PAST_LIMIT = 5
// 価格cron（app/api/cron/update-prices）が相場を取りに行くのは発売後90日まで。
export const MARKET_TRACKING_DAYS = 90
// 未発売で、発表済みの賞がこの数以下なら「一部のみ発表」とみなす（発売済みの最小構成は5賞＝A〜D賞＋ラストワン賞）。
const PARTIAL_MAX_GRADES = 3

type KujiRow = { id: number; title: string; price: number; release_at: string | null; product_id: string | null }

// Supabase(PostgREST)は1回の応答が最大1000行なので、id順に区切って全件取る。
// 途中で失敗したら null（一部だけのデータで過去弾を出さないため）。
async function fetchAll<T>(table: string, columns: string): Promise<T[] | null> {
  const out: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from(table)
      .select(columns)
      .order('id', { ascending: true })
      .range(from, from + PAGE_SIZE - 1)
    if (error || !data) return null
    out.push(...(data as T[]))
    if (data.length < PAGE_SIZE) return out
  }
}

export type PastKuji = {
  id: number
  title: string
  price: number
  release_at: string | null
}

export type KujiData = {
  series: {
    ipName: string
    past: PastKuji[] // 発売日が新しい順
    latest: { id: number; title: string; price: number; release_at: string | null } | null // この弾より後に出た（出る）最新弾
  } | null
}

export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000)
}

// 発売日・価格を比べるときの並び順（発売日→id）。発売日が同じでも順序が揺れないようにする。
function releaseKey(k: { release_at: string | null; id: number }): string {
  return `${k.release_at ?? '9999-99-99'}#${String(k.id).padStart(10, '0')}`
}

export async function loadKujiData(
  self: { id: number; price: number; release_at: string | null; product_id: string | null },
): Promise<KujiData> {
  const allKuji = await fetchAll<KujiRow & { is_active: boolean }>('kuji', 'id, title, price, release_at, product_id, is_active')
  if (!allKuji) return { series: null }
  const kujiList = allKuji.filter(k => k.is_active)
  if (kujiList.length === 0) return { series: null }

  // ── 同じシリーズの過去弾 ──
  let series: KujiData['series'] = null
  const slug = self.product_id ? ipSlugFor(self.product_id) : null
  const ipName = slug ? IP_NAMES[slug] : null
  if (slug && ipName) {
    const selfKey = releaseKey(self)
    const sameIp = kujiList
      .filter(k => k.id !== self.id && k.product_id && ipSlugFor(k.product_id) === slug)
      .sort((a, b) => releaseKey(b).localeCompare(releaseKey(a)))
    const pastRows = sameIp.filter(k => releaseKey(k) < selfKey).slice(0, PAST_LIMIT)
    const newer = sameIp.filter(k => releaseKey(k) > selfKey)

    // 過去弾のA賞の相場は、取得ミスらしい値が混ざるため出さない（発売月・価格・リンクのみ）。
    const past = pastRows.map(k => ({
      id: k.id, title: k.title, price: k.price, release_at: k.release_at,
    }))
    const latestRow = newer[0] ?? null
    if (past.length > 0 || latestRow) {
      series = {
        ipName,
        past,
        latest: latestRow ? { id: latestRow.id, title: latestRow.title, price: latestRow.price, release_at: latestRow.release_at } : null,
      }
    }
  }

  return { series }
}

// 未発売で、発表済みの賞が一部だけと判断できるか。
// 発売済みのくじの最小構成は5賞（ちょこっとシリーズのA〜D賞＋ラストワン賞）なので、
// 4〜5賞の段階では「一部だけ」と言い切れない。3賞以下か、A賞〜の連番が途中で抜けているときだけそうみなす。
export function isPartialLineup(grades: string[]): boolean {
  const uniq = [...new Set(grades)]
  if (uniq.length === 0) return false
  if (uniq.length <= PARTIAL_MAX_GRADES) return true
  const letters = uniq
    .map(g => /^([A-Z])賞$/.exec(g)?.[1])
    .filter((l): l is string => !!l)
    .map(l => l.charCodeAt(0) - 65)
    .sort((a, b) => a - b)
  return letters.length > 0 && letters.some((n, i) => n !== i)
}

export function ymLabel(date: string | null): string {
  return date ? monthLabel(date.slice(0, 7)) : '発売日未定'
}

// MARKET段落用：このくじの上位賞で、頑健な変化率が出せたもの
export function robustTrendSummary(series: { grade: string; trend: TrendResult }[]): string | null {
  const ok = series.filter(s => s.trend.status === 'ok')
  if (ok.length === 0) return null
  const parts = ok.map(s => (s.trend.status === 'ok' ? `${s.grade}${formatPct(s.trend.trend.pct)}` : ''))
  const froms = ok.map(s => (s.trend.status === 'ok' ? s.trend.trend.from : '')).sort()
  const tos = ok.map(s => (s.trend.status === 'ok' ? s.trend.trend.to : '')).sort()
  return `このくじの上位賞の落札相場は、${froms[0]}〜${tos[tos.length - 1]}の記録で発売後最初の3日分と直近3日分の中央値を比べると${parts.join('・')}`
}

// 再販売のくじ：発売前は、元のくじ（初回販売）の賞の相場を出す（2026-11、ポケモン30周年の再販売に向けて）。
// 再販売の賞は初回と同じ品物なので、いま中古で出回っているのは初回販売の分。発売後は、そのくじ自身の相場に切り替わる。
// 元のくじは発売から90日を過ぎると相場の自動更新が止まるため、update-prices の④で発売が近い再販売の元のくじを取り直している。
// 以前は MarketSummary.tsx にあった（2026-12 の作り直しで移した）。
export type FirstSalePrize = PriceSource & { grade: string; name: string }
export type FirstSale = { id: number; release_at: string; prizes: FirstSalePrize[] }

export async function loadFirstSale(kuji: { id: number; title: string; release_at: string | null }): Promise<FirstSale | null> {
  const base = resaleBaseTitle(kuji.title)
  if (!base || !kuji.release_at) return null
  const { data: originals } = await supabase
    .from('kuji')
    .select('id, release_at')
    .eq('title', base)
    .lt('release_at', kuji.release_at)
    .order('release_at', { ascending: false })
    .limit(1)
  const original = originals?.[0]
  if (!original?.release_at) return null
  const { data: prizes } = await supabase
    .from('prizes')
    .select('grade, name, market_price, market_price_updated_at, auction_price_min, auction_price_updated_at')
    .eq('kuji_id', original.id)
    .order('sort_order', { ascending: true })
  return { id: original.id, release_at: original.release_at, prizes: prizes ?? [] }
}
