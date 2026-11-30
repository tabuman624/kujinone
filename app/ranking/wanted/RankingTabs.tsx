'use client'
import { useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import GradeTag from '../../components/GradeTag'

// 人気ランキングの3つの一覧（2026-12 の作り直し。キャンバス「くじページの新しい形」のランキング）。
// - タブは、選んだタブと下の一覧が1枚の紙につながる形（くじページと同じ）。
// - 動き（globals.css の kj-）：タブを切り替えると行が上から順にめくれ、各行の下の赤い線が伸び、
//   1位の札に判子が押される。最初に開いたときも線と判子は1回動く。「視差効果を減らす」の人には出さない。
// データはサーバーで1日1回作る（page.tsx）。

export type PopularPrizeRankingItem = {
  id: number
  name: string
  grade: string
  kuji_id: number
  image_url: string | null
  currentPrice: number | null
  priceUpdatedAt: string | null
  checkCount: number
  kujiTitle: string
}

export type WeeklyRankingItem = {
  id: number
  title: string
  price: number
  image_url: string | null
  banner_url: string | null
  delta: number
}

export type UpcomingRankingItem = {
  id: number
  title: string
  price: number
  image_url: string | null
  banner_url: string | null
  release_at: string | null
  viewCount: number
}

type Tab = 'weekly' | 'popular' | 'upcoming'

const TABS: { id: Tab; label: string }[] = [
  { id: 'weekly', label: '週間急上昇' },
  { id: 'popular', label: '人気の賞' },
  { id: 'upcoming', label: '発売前の注目' },
]

type Row = {
  key: number
  href: string
  image: string | null
  imageLabel: string
  grade?: string
  title: string
  sub: string
  value: string
  valueSub: string
  ratio: number // 赤い線の長さ（1位を1とする）
}

function shortDate(date: string): string {
  return `${Number(date.slice(5, 7))}/${Number(date.slice(8, 10))}`
}

function RankMark({ i, stampAnim }: { i: number; stampAnim: string }) {
  // 1位は朱の札に判子のように押す。2・3位は薄い朱の札、4位から下は数字だけ
  if (i === 0) {
    return (
      <span
        className="kj-anim relative w-9 flex-shrink-0 rounded-[3px] bg-shu-fill text-white text-center font-maru font-black text-sm leading-none py-1.5 pl-1"
        style={{ animation: stampAnim }}
      >
        <span aria-hidden="true" className="absolute left-1 top-1/2 -mt-0.5 w-1 h-1 rounded-full bg-white" />
        1位
      </span>
    )
  }
  if (i < 3) {
    return (
      <span className="relative w-9 flex-shrink-0 rounded-[3px] bg-tag text-shu-ink text-center font-maru font-black text-sm leading-none py-1.5 pl-1">
        <span aria-hidden="true" className="absolute left-1 top-1/2 -mt-0.5 w-1 h-1 rounded-full bg-white" />
        {i + 1}位
      </span>
    )
  }
  return <span className="w-9 flex-shrink-0 text-center font-maru font-black text-sm text-ink-2 tabular-nums">{i + 1}位</span>
}

export default function RankingTabs({
  popularPrizeRanking,
  weeklyRanking,
  upcomingRanking,
  today,
}: {
  popularPrizeRanking: PopularPrizeRankingItem[]
  weeklyRanking: WeeklyRankingItem[]
  upcomingRanking: UpcomingRankingItem[]
  today: string
}) {
  const [tab, setTab] = useState<Tab>('weekly')
  const [flips, setFlips] = useState(0)

  const select = (next: Tab) => {
    if (next === tab) return
    setTab(next)
    setFlips(f => f + 1)
  }

  let rows: Row[] = []
  let lead = ''
  let foot: string[] = []
  if (tab === 'weekly') {
    const max = Math.max(1, ...weeklyRanking.map(r => r.delta))
    rows = weeklyRanking.map(r => ({
      key: r.id,
      href: `/kuji/${r.id}`,
      image: r.banner_url || r.image_url,
      imageLabel: r.title,
      title: r.title,
      sub: `1回${r.price.toLocaleString()}円`,
      value: `+${r.delta.toLocaleString()}`,
      valueSub: '今週の閲覧',
      ratio: r.delta / max,
    }))
    lead = '今週、閲覧数がよく伸びたくじです。'
    foot = ['閲覧数は、くじのねでくじのページが開かれた数です。']
  } else if (tab === 'popular') {
    const max = Math.max(1, ...popularPrizeRanking.map(r => r.checkCount))
    rows = popularPrizeRanking.map(r => ({
      key: r.id,
      href: `/kuji/${r.kuji_id}`,
      image: r.image_url,
      imageLabel: `${r.grade} ${r.name}`,
      grade: r.grade,
      title: r.name,
      sub: r.kujiTitle,
      value: `${r.checkCount.toLocaleString()}回`,
      valueSub: r.currentPrice != null ? `相場 約¥${r.currentPrice.toLocaleString()}` : '',
      ratio: r.checkCount / max,
    }))
    lead = '直近30日に発売したくじの、注目の多い賞です。'
    foot = ['注目＝画像を開いた数と、計算で狙う賞に選んだ数です。', '同じ人の同じ賞は、1日1回まで数えます。']
  } else {
    const max = Math.max(1, ...upcomingRanking.map(r => r.viewCount))
    rows = upcomingRanking.map(r => {
      const days = r.release_at ? Math.round((Date.parse(`${r.release_at}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / 86_400_000) : null
      return {
        key: r.id,
        href: `/kuji/${r.id}`,
        image: r.banner_url || r.image_url,
        imageLabel: r.title,
        title: r.title,
        sub: r.release_at ? `${shortDate(r.release_at)}発売・1回${r.price.toLocaleString()}円` : `1回${r.price.toLocaleString()}円`,
        value: days != null && days > 0 ? `あと${days}日` : '',
        valueSub: `閲覧 ${r.viewCount.toLocaleString()}`,
        ratio: r.viewCount / max,
      }
    })
    lead = '発売前のくじを、閲覧数の多い順に並べています。'
    foot = ['閲覧数は、くじのねでくじのページが開かれた数です。']
  }

  const flipName = flips === 0 ? null : flips % 2 ? 'kjFlipA' : 'kjFlipB'
  // 判子と線は、タブを開くたびに動かす（行ごと作り直すので、名前を変えなくてもやり直される）
  const stampAnim = 'kjStamp 420ms cubic-bezier(.3,1.4,.5,1) 650ms both'

  return (
    <section className="px-4 pt-5 pb-10">
      <div role="tablist" aria-label="ランキングの種類" className="relative z-[1] flex gap-1">
        {TABS.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            id={`rank-tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="rank-panel"
            onClick={() => select(t.id)}
            className={`kj-anim flex-1 h-11 -mb-[1.5px] rounded-t-lg border-[1.5px] border-line font-maru font-black text-[13px] transition-colors ${
              tab === t.id ? 'bg-white text-sumi border-b-white shadow-[inset_0_3px_0_var(--color-shu-fill)]' : 'bg-tab-off text-ink-2 hover:text-sumi'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div id="rank-panel" role="tabpanel" aria-labelledby={`rank-tab-${tab}`} className="bg-white border-[1.5px] border-line rounded-b-lg">
        <p className="px-3 pt-2.5 pb-2 text-xs text-ink-2">{lead}</p>
        {rows.length === 0 && <p className="border-t border-rule px-3 py-8 text-center text-sm text-ink-2">まだ十分なデータがありません。</p>}
        {rows.map((r, i) => (
          <Link
            key={`${tab}-${r.key}`}
            href={r.href}
            className="relative flex items-center gap-2.5 min-h-[62px] px-3 py-2 border-t border-rule text-sumi hover:bg-ground"
          >
            <RankMark i={i} stampAnim={stampAnim} />
            <span className="w-11 h-11 flex-shrink-0 rounded-md overflow-hidden bg-thumb">
              {r.image && <Image src={r.image} alt="" width={44} height={44} className="w-full h-full object-cover" unoptimized />}
            </span>
            <span
              className="kj-anim flex-1 min-w-0"
              style={flipName ? { animation: `${flipName} 380ms cubic-bezier(.2,.7,.3,1) ${Math.min(i, 12) * 30}ms both` } : undefined}
            >
              {r.grade && <GradeTag grade={r.grade} />}
              <span className="block mt-0.5 text-[13px] font-bold leading-snug truncate">{r.title}</span>
              <span className="block text-[11px] text-ink-2 truncate tabular-nums">{r.sub}</span>
            </span>
            <span className="flex-shrink-0 text-right">
              <span className="block font-maru font-black text-[15px] tabular-nums">{r.value}</span>
              {r.valueSub && <span className="block text-[10px] text-ink-2 tabular-nums">{r.valueSub}</span>}
            </span>
            <span
              aria-hidden="true"
              className="kj-anim absolute left-0 -bottom-px h-[3px] bg-shu-fill origin-left opacity-85"
              style={{ width: `${Math.max(4, Math.round(r.ratio * 100))}%`, animation: `kjGrow 700ms cubic-bezier(.2,.8,.2,1) ${200 + Math.min(i, 12) * 45}ms both` }}
            />
          </Link>
        ))}
        <div className="border-t border-rule px-3 pt-2.5 pb-3 text-[11px] leading-relaxed text-ink-2">
          {foot.map(line => <p key={line}>{line}</p>)}
          {rows.length > 0 && <p>赤い線＝1位とくらべた多さ</p>}
        </div>
      </div>
    </section>
  )
}
