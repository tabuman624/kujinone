import Link from 'next/link'
import { supabase } from '../../lib/supabase'
import { lowerFreshValue } from '../../lib/priceFreshness'
import { jaMonthDay } from '../../lib/jst'

// ラストワン賞の記事（ichiban-kuji-last-one）の下に出す「発売中の商品」の表。
//
// 以前は全商品で「残り10本なら〇円」（価格×10）という同じ計算を並べていたため、商品ごとの情報が無かった。
// 今はくじページの LastOneCost と同じ考え方で、ラストワン賞の相場（販売価格と落札価格の低い方、lowerFreshValue）と、
// 「残りを全部引く費用がその相場以下になる残り本数」（相場÷1回の価格の切り捨て）を出す（2026-11）。
// 引くべきかどうかは書かない。総本数は公表されないため、本数の上限には仮定の値（total_count）を使う。
//
// データの取得はページ側（loadLatestKujiRows）で行い、この部品は同期にする
// （非同期のサーバー部品を増やさない方針。2026-10 の ISR Writes 対策）。

const WINDOW_DAYS = 30
const MAX_ROWS = 8
// 相場が取れた商品が1件も無いときだけ使う、残り本数の例
const FALLBACK_REMAINING = 10

const num = { fontVariantNumeric: 'tabular-nums' as const }

export type LatestKujiRow = {
  id: number
  title: string
  price: number
  totalCount: number
  lastOne: { value: number; updatedAt: string; source: 'market' | 'auction' } | null
}

export async function loadLatestKujiRows(): Promise<LatestKujiRow[]> {
  // 発売済みの判定はくじページと同じUTCの日付
  const today = new Date().toISOString().slice(0, 10)
  const windowStartDate = new Date()
  windowStartDate.setDate(windowStartDate.getDate() - WINDOW_DAYS)
  const windowStart = windowStartDate.toISOString().slice(0, 10)

  const { data: kujiList } = await supabase
    .from('kuji')
    .select('id, title, price, total_count')
    .gte('release_at', windowStart)
    .lte('release_at', today)
    .order('release_at', { ascending: false })
    .order('id', { ascending: false })
  if (!kujiList || kujiList.length === 0) return []

  const { data: lastOnePrizes } = await supabase
    .from('prizes')
    .select('kuji_id, market_price, market_price_updated_at, auction_price_min, auction_price_updated_at')
    .in('kuji_id', kujiList.map(k => k.id))
    .eq('grade', 'ラストワン賞')
  const lastOneByKuji = new Map((lastOnePrizes ?? []).map(p => [p.kuji_id as number, p]))

  return kujiList
    .filter(k => lastOneByKuji.has(k.id) && k.total_count > 0)
    .map(k => ({
      id: k.id,
      title: k.title,
      price: k.price,
      totalCount: k.total_count,
      lastOne: lowerFreshValue(lastOneByKuji.get(k.id)!),
    }))
}

function RowLink({ id, first, children }: { id: number; first: boolean; children: React.ReactNode }) {
  return (
    <Link
      href={`/kuji/${id}`}
      className={`flex items-center justify-between gap-3 min-h-[60px] px-3.5 py-2.5 text-sumi hover:text-shu-ink ${first ? '' : 'border-t border-rule'}`}
    >
      {children}
    </Link>
  )
}

// 2026-12-01：コラムの「話しかける書き方」に合わせて見た目と文を作り直した。
// 記事の「ものさしは何回分」に合わせて、右に「相場が1回の何回分か」を大きく出す。
export default function LatestKujiTable({ rows }: { rows: LatestKujiRow[] }) {
  const priced = rows.filter(r => r.lastOne).slice(0, MAX_ROWS)

  if (priced.length === 0) {
    const examples = rows.slice(0, 3)
    if (examples.length === 0) return null
    return (
      <section aria-labelledby="latest-lo-h" className="px-5 pt-8">
        <h2 id="latest-lo-h" className="font-maru font-black text-[19px] leading-snug">発売中のくじで見る</h2>
        <p className="mt-2 text-[13.5px] leading-[1.85] text-ink-3">残り{FALLBACK_REMAINING}本から引き切る費用です。</p>
        <div className="mt-3 bg-white border-[1.5px] border-line rounded-lg">
          {examples.map((k, i) => (
            <RowLink key={k.id} id={k.id} first={i === 0}>
              <span className="min-w-0 text-[13px] font-bold truncate">{k.title}</span>
              <span className="flex-shrink-0 font-maru font-black text-[15px]" style={num}>{(FALLBACK_REMAINING * k.price).toLocaleString()}円</span>
            </RowLink>
          ))}
        </div>
      </section>
    )
  }

  return (
    <section aria-labelledby="latest-lo-h" className="px-5 pt-8">
      <h2 id="latest-lo-h" className="font-maru font-black text-[19px] leading-snug">発売中のくじのラストワン賞</h2>
      <p className="mt-2 text-[13.5px] leading-[1.85] text-ink-3">
        相場が、1回の何回分かを並べました。
        <br />
        残りがその本数以下なら、相場のほうが上です。
      </p>
      <div className="mt-3 bg-white border-[1.5px] border-line rounded-lg">
        {priced.map((k, i) => {
          const lo = k.lastOne!
          const times = Math.floor(lo.value / k.price)
          return (
            <RowLink key={k.id} id={k.id} first={i === 0}>
              <span className="min-w-0">
                <span className="block text-[13px] font-bold leading-snug truncate">{k.title}</span>
                <span className="block mt-0.5 text-[11px] text-ink-2" style={num}>
                  1回{k.price.toLocaleString()}円・{lo.source === 'auction' ? '落札相場' : '中古相場'} 約{lo.value.toLocaleString()}円（{jaMonthDay(lo.updatedAt)}）
                </span>
              </span>
              <span className="flex-shrink-0 text-right font-maru font-black text-[16px] leading-tight" style={num}>
                {times < 1 ? '1回分未満' : `${times}回分`}
              </span>
            </RowLink>
          )
        })}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-2">
        相場は、販売価格と落札価格の低いほう。
        <br />
        毎日更新しています。
      </p>
    </section>
  )
}
