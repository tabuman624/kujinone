import type { IpKuji } from '../../lib/ipGroups'

function fmtDate(d: string) {
  const parts = d.split('-').map(Number)
  return `${parts[0]}年${parts[1]}月`
}

// aRange：発売済みのくじのA賞の落札相場の幅（page.tsx で「歴代」の相場と同じ値から作る）。
// 以前はA〜C賞をまとめた中古相場の平均を出していたが、大きなフィギュアと小さなぬいぐるみが混ざり、
// 1つの高い賞に引っぱられて目安にならなかった。値も Yahoo!ショッピングの売り値で、
// 「歴代」の落札相場と同じ賞で食い違っていた（2026-12-27）。
export default function IpStats({ kujiList, aRange }: { kujiList: IpKuji[]; aRange: { min: number; max: number; count: number } | null }) {
  if (kujiList.length === 0) return null

  const prices = kujiList.map(k => k.price)
  const minPrice = Math.min(...prices)
  const maxPrice = Math.max(...prices)

  // 発売順で最初と最新弾の価格を比較する。厳密な時系列グラフではなく、
  // 事実として言える範囲のシンプルな比較に留める（断定的な推測は避ける）。
  const releasedSorted = kujiList
    .filter((k): k is IpKuji & { release_at: string } => k.release_at != null)
    .sort((a, b) => a.release_at.localeCompare(b.release_at))
  const earliest = releasedSorted[0]
  const latest = releasedSorted[releasedSorted.length - 1]
  const priceTrend = releasedSorted.length >= 2 && earliest.id !== latest.id
    ? { diff: latest.price - earliest.price }
    : null

  return (
    <div className="px-5 pt-2 pb-4">
      <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 text-sm text-stone-600 leading-relaxed space-y-2">
        <p>
          このシリーズは{kujiList.length}弾展開され、1回あたりの価格は<strong className="text-stone-800">¥{minPrice.toLocaleString()}〜¥{maxPrice.toLocaleString()}</strong>の範囲です。
        </p>
        {priceTrend && (
          <p>
            {fmtDate(earliest.release_at)}発売の『{earliest.title}』が¥{earliest.price.toLocaleString()}、最新弾『{latest.title}』が¥{latest.price.toLocaleString()}で、
            {priceTrend.diff === 0
              ? '価格に大きな変動はありません。'
              : priceTrend.diff > 0
                ? `¥${priceTrend.diff.toLocaleString()}上がっています。`
                : `¥${Math.abs(priceTrend.diff).toLocaleString()}下がっています。`}
          </p>
        )}
        {aRange && (
          <p>
            A賞の落札相場は、くじによって<strong className="text-stone-800 whitespace-nowrap">約¥{aRange.min.toLocaleString()}〜¥{aRange.max.toLocaleString()}</strong>です（値が取れた{aRange.count}弾）。
          </p>
        )}
      </div>
    </div>
  )
}
