// 注: ../../lib は app/lib を指す（ルート直下の lib/ とは別の実体）
import { freshValue } from '../../lib/priceFreshness'

// くじページの相場まわりの共通の関数（説明文の上の賞の相場・データの最終更新日）。
// 表示の部品（平均回数の表・ラストワン賞の分かれ目など）は、2026-12 の作り直しで BeforeDraw.tsx に移した。

export type EvPrize = {
  grade: string
  name: string
  total: number
  market_price?: number | null
  market_price_updated_at?: string | null
  auction_price_min?: number | null
  auction_price_updated_at?: string | null
}

export type TopPrizeValue = { grade: string; name: string; fresh: { value: number; updatedAt: string } }

const TOP_GRADES = ['A賞', 'B賞', 'C賞']

// 中古相場は「発売済み」かつ「取得から60日以内」のものだけを事実として扱う。
// 未発売の商品に流通前の価格を当てても意味がないため（過去の方針 cfb0fbe と同じ考え方）。
export function topPrizeValues(prizes: EvPrize[], isReleased: boolean): TopPrizeValue[] {
  if (!isReleased) return []
  return prizes
    .filter(p => TOP_GRADES.includes(p.grade))
    .map(p => ({ grade: p.grade, name: p.name, fresh: freshValue(p) }))
    .filter((p): p is TopPrizeValue => p.fresh != null)
}

// このページのデータ最終更新 = 商品データ・相場データ（全賞対象）のうち最新のタイムスタンプ。
// レンダー時刻ではなく実データの更新日を使う（ADSENSE_SPEC B-3 / revalidate緩和後も虚偽表示にしないため）。
export function pageLastUpdated(kujiUpdatedAt: string | null, prizes: EvPrize[]): string | null {
  const stamps = [
    kujiUpdatedAt,
    ...prizes.map(p => p.market_price_updated_at),
    ...prizes.map(p => p.auction_price_updated_at),
  ].filter((t): t is string => !!t)
  return stamps.length > 0 ? stamps.sort().at(-1)! : null
}

