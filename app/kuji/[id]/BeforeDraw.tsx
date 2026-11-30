import Link from 'next/link'
import { expectedDraws } from '../../lib/ev'
import { shortDate } from '../../lib/jst'

// 「引く前に」（2026-12 の作り直し）。以前の「このくじのデータ」のうち、引くかどうかを決める数字だけを1枚にまとめた。
// - ラストワン賞の分かれ目（発売後で、ラストワン賞の相場があるとき）。金額は lowerFreshValue（販売価格と落札の低い方）。
//   高めに出やすい販売価格で本数を大きく見せないため（以前の LastOneCost と同じ）。
// - 目当ての賞が出るまでの平均回数（目当ての賞が1〜3本の場合）。総本数が仮定なら、そう書く。
// - 計算ページへのボタン、全部買い・確率・ラストワン賞の記事へのリンク（確率の記事へのリンクは 11/15 から測っているので外さない）。
// 上の賞の中古相場・上位賞合計は、上の賞の一覧と同じ数字なので出さない。発売後の相場の動きは「売るなら」の ▲▼ に移した。

const ASSUMED_COUNTS = [1, 2, 3]

function formatDraws(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(1)
}

export default function BeforeDraw({
  kujiId,
  price,
  totalCount,
  assumed,
  hasLastOne,
  lastOneMarket,
}: {
  kujiId: number
  price: number
  totalCount: number
  assumed: boolean
  hasLastOne: boolean
  lastOneMarket: { value: number; updatedAt: string; source: 'market' | 'auction' } | null
}) {
  const breakEven = lastOneMarket ? Math.floor(lastOneMarket.value / price) : null
  const marketWord = lastOneMarket?.source === 'auction' ? '落札相場' : '中古相場'

  return (
    <section aria-labelledby="before-h" className="px-4 pt-8">
      <h2 id="before-h" className="font-maru font-black text-xl mb-3">引く前に</h2>
      <div className="bg-white border-[1.5px] border-line rounded-lg p-4">
        {hasLastOne && (
          <>
            <p className="text-xs font-bold text-ink-2">{lastOneMarket ? 'ラストワン賞の分かれ目' : 'ラストワン賞を確実に取る費用'}</p>
            {lastOneMarket && breakEven != null && breakEven >= 2 && breakEven < totalCount ? (
              <>
                <p className="mt-1 font-maru font-black text-[26px] text-shu-ink tabular-nums">残り{breakEven}本以下</p>
                <p className="mt-1 text-xs leading-relaxed text-ink-3">ここからなら、全部引く方が相場より安く取れます。</p>
                <p className="mt-0.5 text-[11px] text-ink-2 tabular-nums">
                  全部引く {(breakEven * price).toLocaleString()}円・{marketWord} 約{lastOneMarket.value.toLocaleString()}円（{shortDate(lastOneMarket.updatedAt)}時点）
                </p>
              </>
            ) : lastOneMarket && breakEven != null && breakEven >= totalCount ? (
              <p className="mt-1 text-[13px] leading-relaxed text-ink-3 tabular-nums">
                {marketWord}（約{lastOneMarket.value.toLocaleString()}円）は、全部引く費用より高い金額です。
              </p>
            ) : lastOneMarket && breakEven != null && breakEven < 2 ? (
              <p className="mt-1 text-[13px] leading-relaxed text-ink-3 tabular-nums">
                {marketWord}（約{lastOneMarket.value.toLocaleString()}円）は、{breakEven === 1 ? '最後の1本を引く費用ほどです。' : '1回の価格より低い金額です。'}
              </p>
            ) : (
              <>
                <p className="mt-1 font-maru font-black text-[22px] text-shu-ink tabular-nums">残りの本数 × {price.toLocaleString()}円</p>
              </>
            )}
            <div aria-hidden="true" className="border-t-[1.5px] border-dashed border-line my-4" />
          </>
        )}

        <p className="text-xs font-bold text-ink-2 mb-2">
          狙いの賞が出るまで{assumed ? `（総本数${totalCount}本と仮定）` : ''}
        </p>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] gap-x-3.5 gap-y-2 items-baseline text-[13px] tabular-nums">
          {ASSUMED_COUNTS.map(k => {
            const avg = expectedDraws(totalCount, k)
            return (
              <div key={k} className="contents">
                <span className="text-ink-3">{k}本入りの賞</span>
                <span className="font-maru font-black text-[17px] text-right">平均{formatDraws(avg)}回目</span>
                <span className="text-ink-3 text-right">約{Math.round(avg * price).toLocaleString()}円</span>
              </div>
            )
          })}
        </div>

        <Link
          href={`/calc?kuji_id=${kujiId}`}
          className="flex items-center justify-center h-12 mt-4 rounded-md bg-shu-fill text-white font-maru font-bold text-[15px] hover:bg-shu-ink"
        >
          狙いの賞で計算する
        </Link>
        <p className="mt-2.5 text-[11px] leading-relaxed text-ink-2 tabular-nums">
          {assumed ? <>総本数は公表されていないので、{totalCount}本と仮定しています。</> : <>このくじのロット数は{totalCount}本です。</>}
          <br />
          ロット総額は{(price * totalCount).toLocaleString()}円です。
        </p>
      </div>
      <div className="flex flex-col mt-2">
        <Link href="/blog/ichiban-kuji-probability" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">A賞などが当たる確率の早見表</Link>
        <Link href="/blog/ichiban-kuji-last-one" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">ラストワン賞の狙い方</Link>
        <Link href="/blog/ichiban-kuji-all-buy" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">全部買いの費用と注意点</Link>
      </div>
    </section>
  )
}
