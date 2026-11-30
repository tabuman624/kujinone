import { supabase } from '../../lib/supabase'
import { robustTrend, type PricePoint, type TrendResult } from '../../lib/priceTrend'

// 全部の賞の落札相場の記録（price_history）と、発売直後→直近の変化（robustTrend）。
// 「売るなら」の各行の ▲▼ と、下の相場の説明文（上の賞の変化）に使う（2026-12 の作り直し）。
// 以前は A〜C賞・ラストワン賞だけを読んでいた（PriceSparkline の loadSparklineSeries）。
// データ取得はページでまとめて行う（子でawaitするとISRの出力順が揺れるため）。
export type PrizeSeries = { id: number; grade: string; name: string; points: PricePoint[]; trend: TrendResult }

export async function loadPrizeSeries(
  prizes: { id: number; grade: string; name: string }[],
  isReleased: boolean,
  releaseAt: string | null,
): Promise<PrizeSeries[]> {
  // 発売前の記録は「発売後の変化」ではないので使わない
  if (!isReleased || !releaseAt || prizes.length === 0) return []
  // 1日1件。発売から7日は毎日、そのあとは数日おきなので、13賞でも1000行の上限には届かない
  const { data: history } = await supabase
    .from('price_history')
    .select('prize_id, price, recorded_at')
    .in('prize_id', prizes.map(p => p.id))
    .gte('recorded_at', releaseAt)
    .order('prize_id', { ascending: true })
    .order('recorded_at', { ascending: true })
  if (!history || history.length === 0) return []

  const byPrize = new Map<number, PricePoint[]>()
  for (const h of history) {
    const arr = byPrize.get(h.prize_id) ?? []
    arr.push({ price: h.price, recorded_at: h.recorded_at })
    byPrize.set(h.prize_id, arr)
  }
  return prizes.map(p => {
    const points = byPrize.get(p.id) ?? []
    return { id: p.id, grade: p.grade, name: p.name, points, trend: robustTrend(points) }
  })
}
