'use client'

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import Image from 'next/image'
import AffiliateAnchor from '../../components/AffiliateAnchor'
import GradeTag from '../../components/GradeTag'
import { fetchInterestCounts } from '../../lib/liveCounts'
import { trackInterest } from '../../lib/trackInterest'

// 賞の一覧（2026-12 の作り直し。キャンバス「くじページの新しい形」の案3）。
// 以前の「相場のまとめ」「賞一覧」「注目度」の3つの欄を、この1つにまとめた。同じ賞がページに3回出ていた。
// - 1つの賞を1行に。左に賞の画像（押すと大きくなり、左右にめくれる）、名前の上に穴の開いた札の形の「A賞」。
// - 発売後は「買うなら／売るなら」のタブ。買うならはお店で売られている値段（freshValue）、売るならはヤフオクで
//   売れた値段（freshAuctionValue）と、発売直後→直近の上げ下げ。行を押すとメルカリ（売るならは売り切れの出品）。
//   2つのタブの中身は、どちらも HTML に入れておき、選んでいない方を hidden で隠す（下の panel）。
// - 注目（画像を開いた数と、計算で狙う賞に選んだ数。prize_interest）は、各行の下の端の朱の線。
//   閲覧のたびに変わる数なので、HTML には入れずにブラウザで読む（ISR の書き込みを増やさないため。liveCounts.ts）。
// - 発売前は値段の代わりに注目の割合を出す。
// 動きは globals.css の kj-。押したときの動き（値段がめくれる・画像）と、数が届いたときに1回だけの動き（ゲージ・判子）。

export type BoardPrize = {
  id: number
  grade: string
  name: string
  kinds: number | null
  imageUrl: string | null
  buy: number | null
  sell: number | null
  trend: number | null
  buyHref: string | null
  sellHref: string | null
}

type Tab = 'buy' | 'sell'

function formatTrend(pct: number): string {
  if (pct === 0) return '±0%'
  return pct > 0 ? `▲${pct}%` : `▼${Math.abs(pct)}%`
}

export default function PrizeBoard({
  prizes,
  tabs,
  buyLabel,
  buyDate,
  sellDate,
  buyNote,
  sellNote,
  rowEventLabel,
  sellEventLabel,
  tabEventLabel,
  showShare,
  pendingNote,
  buyFooter,
  sellFooter,
}: {
  prizes: BoardPrize[]
  tabs: boolean // 発売後は「買うなら／売るなら」を出す
  buyLabel: string // 一覧の上の左（買うなら・発売前の説明）
  buyDate: string | null
  sellDate: string | null
  buyNote: string | null // 一覧の下（行を押すと何が開くか）
  sellNote: string
  rowEventLabel: string
  sellEventLabel: string
  tabEventLabel: string
  showShare: boolean // 発売前：値段の代わりに注目の割合を出す
  pendingNote?: string
  buyFooter?: React.ReactNode
  sellFooter?: React.ReactNode
}) {
  const [tab, setTab] = useState<Tab>('buy')
  const [flips, setFlips] = useState(0)
  const [interest, setInterest] = useState<Record<number, number> | null>(null)
  const [active, setActive] = useState<number | null>(null)
  const [lightboxAnim, setLightboxAnim] = useState('kjZoomIn')
  const touchX = useRef<number | null>(null)

  useEffect(() => {
    let cancelled = false
    fetchInterestCounts(prizes.map(p => p.id)).then(map => {
      if (!cancelled && map) setInterest(map)
    })
    return () => { cancelled = true }
  }, [prizes])

  const counts = prizes.map(p => interest?.[p.id] ?? 0)
  const totalCount = counts.reduce((a, b) => a + b, 0)
  const maxCount = Math.max(0, ...counts)
  const hasInterest = interest != null && totalCount > 0
  // 上げ下げ（▲▼）が1つでもあるときだけ、売るならに▲▼の列を作る。
  // 発売から日が浅いくじはどの賞にも無く、空いた列のぶん値段が左に寄って見えていた（2026-12-15、オーナーの指摘）
  const hasTrend = prizes.some(p => p.trend != null)

  // 画像のある賞だけを、大きくしたときにめくれる順にする
  const withImage = prizes.map((p, i) => (p.imageUrl ? i : -1)).filter(i => i >= 0)

  const select = (next: Tab) => {
    if (next === tab) return
    setTab(next)
    setFlips(f => f + 1)
    if (next === 'sell') {
      window.gtag?.('event', 'price_tab', { link_label: tabEventLabel, page_path: window.location.pathname })
    }
  }

  const open = (i: number) => {
    setLightboxAnim('kjZoomIn')
    setActive(i)
    trackInterest(prizes[i].id)
  }
  const step = (dir: 1 | -1) => {
    if (active == null || withImage.length < 2) return
    const pos = withImage.indexOf(active)
    const next = withImage[(pos + dir + withImage.length) % withImage.length]
    const base = dir > 0 ? 'kjFromRight' : 'kjFromLeft'
    setLightboxAnim(prev => (prev === `${base}A` ? `${base}B` : `${base}A`))
    setActive(next)
  }

  useEffect(() => {
    if (active == null) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setActive(null)
      else if (e.key === 'ArrowRight') step(1)
      else if (e.key === 'ArrowLeft') step(-1)
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  })

  const flipName = flips === 0 ? null : flips % 2 ? 'kjFlipA' : 'kjFlipB'
  // 判子とゲージの動きは、最初に数が届いたときの1回だけ。タブを戻したときに動き直さないよう、切り替えたあとは外す
  const firstView = flips === 0

  // 「買うなら」と「売るなら」の中身。両方を HTML に入れておき、選んでいない方は隠す（2026-12-15）。
  // 以前は選んでいるタブだけを描いていたので、売るならの値段（ヤフオクの落札相場と上げ下げ）が HTML に無く、
  // Google から見えていなかった。12/1 より前の「相場のまとめ」は両方を HTML に入れていた。
  const panel = (mode: Tab) => {
    const sell = mode === 'sell'
    const date = sell ? sellDate : buyDate
    const note = sell ? sellNote : buyNote
    return (
      <>
        <div className="flex justify-between gap-3 px-3 pt-2.5 pb-2 text-xs text-ink-2">
          <span>{sell ? 'ヤフオクで売れた値段' : buyLabel}</span>
          {date && <span className="flex-shrink-0 tabular-nums">{date}時点</span>}
        </div>
        {pendingNote && <p className="px-3 pb-2 text-xs text-ink-3">{pendingNote}</p>}

        {prizes.map((p, i) => {
          const count = counts[i]
          const value = sell ? p.sell : p.buy
          const href = sell ? p.sellHref : p.buyHref
          const isTop = hasInterest && !sell && count === maxCount
          const rowInner = (
            <>
              <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5">
                  <GradeTag grade={p.grade} />
                  {p.kinds != null && p.kinds > 1 && <span className="text-[11px] text-ink-2">{p.kinds}種</span>}
                  {isTop && (
                    <span
                      className="kj-anim inline-block font-maru font-black text-[10px] leading-[1.4] text-shu-ink border-[1.5px] border-shu-ink rounded px-1"
                      style={{ transform: 'rotate(-6deg)', animation: firstView ? 'kjStamp 420ms cubic-bezier(.3,1.4,.5,1) 900ms both' : undefined }}
                    >
                      人気1位
                    </span>
                  )}
                </span>
                <span className="block mt-[3px] text-[13.5px] font-bold leading-snug truncate">{p.name}</span>
              </span>
              <span
                className="kj-anim flex-shrink-0 text-right whitespace-nowrap"
                style={flipName ? { animation: `${flipName} 380ms cubic-bezier(.2,.7,.3,1) ${i * 28}ms both` } : undefined}
              >
                {showShare && !sell ? (
                  <span className="font-maru font-black text-[17px] tabular-nums">{hasInterest ? `${Math.round((count / totalCount) * 100)}%` : '—'}</span>
                ) : value != null ? (
                  <>
                    <span className="text-[10px] text-ink-2 mr-px">約</span>
                    <span className="font-maru font-black text-base tabular-nums">¥{value.toLocaleString()}</span>
                  </>
                ) : (
                  <span className="text-sm text-ink-2">—</span>
                )}
              </span>
              {sell && hasTrend && (
                <span
                  className="kj-anim flex-shrink-0 w-11 text-right text-[11px] font-bold tabular-nums"
                  style={{
                    color: p.trend == null ? undefined : p.trend > 0 ? 'var(--color-shu-ink)' : p.trend < 0 ? 'var(--color-down)' : 'var(--color-ink-2)',
                    animation: `kjFade 300ms ease-out ${i * 28 + 220}ms both`,
                  }}
                >
                  {p.trend != null ? formatTrend(p.trend) : ''}
                </span>
              )}
              {href && <span aria-hidden="true" className="flex-shrink-0 text-[11px] text-shu-ink">↗</span>}
            </>
          )
          return (
            <div key={p.id} className="relative flex items-center gap-2.5 px-3 py-1.5 border-t border-rule">
              {p.imageUrl ? (
                <button
                  type="button"
                  aria-label={`${p.grade} ${p.name} の画像を大きく見る`}
                  onClick={() => open(i)}
                  className="relative w-11 h-11 flex-shrink-0 rounded-md bg-thumb cursor-zoom-in"
                >
                  <Image src={p.imageUrl} alt="" width={44} height={44} className="w-full h-full object-cover rounded-md" unoptimized />
                  <span aria-hidden="true" className="absolute -right-1 -bottom-1 w-[17px] h-[17px] rounded-full bg-white border border-line flex items-center justify-center">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#6B6460" strokeWidth="3" strokeLinecap="round">
                      <circle cx="10" cy="10" r="6" />
                      <path d="M15 15l5 5" />
                    </svg>
                  </span>
                </button>
              ) : (
                <span aria-hidden="true" className="w-11 h-11 flex-shrink-0 rounded-md bg-thumb" />
              )}
              {href ? (
                <AffiliateAnchor
                  href={href}
                  eventLabel={sell ? sellEventLabel : rowEventLabel}
                  className="flex-1 min-w-0 flex items-center gap-2 min-h-11 text-sumi group"
                >
                  {rowInner}
                </AffiliateAnchor>
              ) : (
                <div className="flex-1 min-w-0 flex items-center gap-2 min-h-11">{rowInner}</div>
              )}
              {/* 注目のゲージ（買うならだけ） */}
              {!sell && hasInterest && count > 0 && (
                <span
                  aria-hidden="true"
                  className="kj-anim absolute left-0 -bottom-px h-[3px] bg-shu-fill origin-left"
                  style={{
                    width: `${Math.round((count / maxCount) * 100)}%`,
                    opacity: 0.85,
                    animation: firstView ? `kjGrow 700ms cubic-bezier(.2,.8,.2,1) ${200 + i * 50}ms both` : undefined,
                  }}
                />
              )}
            </div>
          )
        })}

        <div className="border-t border-rule px-3 pt-2.5 pb-3 text-[11px] leading-relaxed text-ink-2">
          {note && <p>{note}</p>}
          {sell ? (
            hasTrend && <p>▲▼＝発売直後の3日から、直近の3日までの動き</p>
          ) : (
            hasInterest && <p>赤い線{showShare ? 'と％' : ''}＝注目の多さ</p>
          )}
        </div>

        {sell ? sellFooter : buyFooter}
      </>
    )
  }

  return (
    <>
      {tabs && (
        <div role="tablist" aria-label="値段の見方" className="relative z-[1] flex gap-1">
          {(['buy', 'sell'] as const).map(t => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`price-tab-${t}`}
              aria-selected={tab === t}
              aria-controls={`price-panel-${t}`}
              onClick={() => select(t)}
              className={`kj-anim flex-1 h-11 -mb-[1.5px] rounded-t-lg border-[1.5px] border-line font-maru font-black text-[15px] transition-colors ${
                tab === t ? 'bg-white text-sumi border-b-white shadow-[inset_0_3px_0_var(--color-shu-fill)]' : 'bg-tab-off text-ink-2 hover:text-sumi'
              }`}
            >
              {t === 'buy' ? '買うなら' : '売るなら'}
            </button>
          ))}
        </div>
      )}

      <div className={`bg-white border-[1.5px] border-line ${tabs ? 'rounded-b-lg' : 'rounded-lg'}`}>
        {tabs ? (
          (['buy', 'sell'] as const).map(t => (
            <div key={t} id={`price-panel-${t}`} role="tabpanel" aria-labelledby={`price-tab-${t}`} hidden={tab !== t}>
              {panel(t)}
            </div>
          ))
        ) : (
          panel('buy')
        )}
      </div>

      {active != null &&
        createPortal(
          // document.body の直下に出す。動きのある祖先の内側だと position: fixed の基準がずれるため（PrizeList の頃と同じ）
          <div className="fixed inset-0 z-50">
            <button
              type="button"
              aria-label="閉じる"
              onClick={() => setActive(null)}
              className="kj-anim absolute inset-0 w-full h-full bg-[rgba(28,25,23,0.86)] cursor-zoom-out"
              style={{ animation: 'kjFade 200ms ease-out both' }}
            />
            <div className="absolute inset-0 flex flex-col items-center justify-center px-6 pointer-events-none">
              <div
                key={active}
                className="kj-anim pointer-events-auto"
                style={{ animation: `${lightboxAnim} 260ms cubic-bezier(.2,.8,.2,1) both` }}
                onTouchStart={e => { touchX.current = e.touches[0]?.clientX ?? null }}
                onTouchEnd={e => {
                  const start = touchX.current
                  touchX.current = null
                  const end = e.changedTouches[0]?.clientX
                  if (start == null || end == null) return
                  if (end - start < -40) step(1)
                  else if (end - start > 40) step(-1)
                }}
              >
                <Image
                  src={prizes[active].imageUrl!}
                  alt={`${prizes[active].grade} ${prizes[active].name}`}
                  width={480}
                  height={480}
                  className="rounded-2xl object-contain bg-white"
                  style={{ width: 'auto', height: 'auto', maxWidth: '85vw', maxHeight: '60vh' }}
                  unoptimized
                />
              </div>
              <p className="mt-4 text-white text-sm font-bold text-center">{prizes[active].grade}　{prizes[active].name}</p>
              {withImage.length > 1 && (
                <div className="flex items-center gap-4 mt-3 pointer-events-auto">
                  <button type="button" aria-label="前の賞" onClick={() => step(-1)} className="w-11 h-11 rounded-full bg-white/20 text-white text-2xl">‹</button>
                  <span className="min-w-14 text-center text-[13px] text-[#D6D3D1] tabular-nums">
                    {withImage.indexOf(active) + 1} / {withImage.length}
                  </span>
                  <button type="button" aria-label="次の賞" onClick={() => step(1)} className="w-11 h-11 rounded-full bg-white/20 text-white text-2xl">›</button>
                </div>
              )}
              <p className="mt-3 text-xs leading-relaxed text-[#D6D3D1] text-center">
                {withImage.length > 1 && <>左右にめくると、次の賞が見られます。<br /></>}
                外を押すと閉じます。
              </p>
            </div>
          </div>,
          document.body,
        )}
    </>
  )
}
