'use client'

import { useState } from 'react'

// 相場のまとめの「買うなら／売るなら」の切り替え（2026-11-28）。
// 両方の中身をサーバーで HTML に入れておき、見えない方は hidden で隠す（検索エンジンにも両方が読まれるように）。
// 「売るなら」を押したら price_tab を送る（link_label は MarketSummary から。押した数で、売る人がどれだけ来ているかを見る）。
export default function PriceTabs({
  buy,
  sell,
  sellEventLabel,
}: {
  buy: React.ReactNode
  sell: React.ReactNode
  sellEventLabel: string
}) {
  const [tab, setTab] = useState<'buy' | 'sell'>('buy')

  const select = (next: 'buy' | 'sell') => {
    if (next === tab) return
    setTab(next)
    if (next === 'sell') {
      window.gtag?.('event', 'price_tab', { link_label: sellEventLabel, page_path: window.location.pathname })
    }
  }

  return (
    <>
      <div role="tablist" aria-label="相場の見方" className="flex gap-1 p-1 mb-3 bg-stone-200/70 rounded-lg">
        {(['buy', 'sell'] as const).map(t => (
          <button
            key={t}
            type="button"
            role="tab"
            id={`price-tab-${t}`}
            aria-selected={tab === t}
            aria-controls={`price-panel-${t}`}
            onClick={() => select(t)}
            className={`flex-1 h-11 rounded-md text-sm font-bold transition-colors ${tab === t ? 'bg-white text-stone-800 shadow-sm' : 'text-stone-500 hover:text-stone-700'}`}
          >
            {t === 'buy' ? '買うなら' : '売るなら'}
          </button>
        ))}
      </div>
      <div role="tabpanel" id="price-panel-buy" aria-labelledby="price-tab-buy" hidden={tab !== 'buy'}>
        {buy}
      </div>
      <div role="tabpanel" id="price-panel-sell" aria-labelledby="price-tab-sell" hidden={tab !== 'sell'}>
        {sell}
      </div>
    </>
  )
}
