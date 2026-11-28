// 相場のまとめの見出し（見出しの名前と「○/○時点」）。サーバーの MarketSummary と、クライアントの PriceTabs の両方から使う。
export default function PriceHeading({ heading, date }: { heading: string; date: string | null }) {
  return (
    <div className="flex items-baseline justify-between gap-2 mb-3">
      <h2 className="text-xs font-black text-stone-400 tracking-wider">{heading}</h2>
      {date && <span className="text-[11px] text-stone-400" style={{ fontVariantNumeric: 'tabular-nums' }}>{date}時点</span>}
    </div>
  )
}
