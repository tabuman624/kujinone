import type { Metadata } from 'next'
import { supabase } from '../../lib/supabase'
import RankingTabs, { type PopularPrizeRankingItem, type WeeklyRankingItem, type UpcomingRankingItem } from './RankingTabs'
import Link from 'next/link'
import { todayJst } from '../../lib/jst'
import { freshValue } from '../../lib/priceFreshness'

// Vercelは再生成のたびに（内容が同じでも）ISR Writeを計上するため、再生成は1日1回に抑える。
// 日付の切り替わり後の更新は /api/cron/revalidate-changed（毎日0時台）が行う。
export const revalidate = 86400

export const metadata: Metadata = {
  title: '人気ランキング｜みんなが狙っている賞・週間急上昇くじ',
  description: '一番くじの期待値計算ツールで実際にチェックされた回数をもとにした人気の賞ランキングと、直近1週間の閲覧数の伸びをもとにした週間急上昇ランキング、発売前の注目くじランキング。ヤフオク相場もあわせてチェックできます。',
  alternates: { canonical: '/ranking/wanted' },
}

export default async function WantedRankingPage() {
  const today = todayJst()
  const thirtyDaysAgoDate = new Date()
  thirtyDaysAgoDate.setDate(thirtyDaysAgoDate.getDate() - 30)
  const thirtyDaysAgo = thirtyDaysAgoDate.toISOString().slice(0, 10)

  // ── 人気の賞: 期待値計算でチェックされた回数（直近30日に発売したくじに限定）──
  const { data: interests } = await supabase
    .from('prize_interest')
    .select('prize_id, check_count')
    .gt('check_count', 0)
    .order('check_count', { ascending: false })
    .limit(50)

  const prizeIds = (interests ?? []).map(i => i.prize_id)
  const { data: prizes } = prizeIds.length > 0
    ? await supabase.from('prizes').select('id, name, grade, kuji_id, image_url, market_price, market_price_updated_at, auction_price_min, auction_price_updated_at').in('id', prizeIds)
    : { data: [] as Array<{ id: number; name: string; grade: string; kuji_id: number; image_url: string | null; market_price: number | null; market_price_updated_at: string | null; auction_price_min: number | null; auction_price_updated_at: string | null }> }

  const kujiIds = [...new Set((prizes ?? []).map(p => p.kuji_id))]
  const { data: kujiList } = kujiIds.length > 0
    ? await supabase.from('kuji').select('id, title, release_at').in('id', kujiIds)
    : { data: [] as Array<{ id: number; title: string; release_at: string | null }> }

  const prizeMap = Object.fromEntries((prizes ?? []).map(p => [p.id, p]))
  const kujiTitleMap = Object.fromEntries((kujiList ?? []).map(k => [k.id, k.title as string]))
  const kujiReleaseMap = Object.fromEntries((kujiList ?? []).map(k => [k.id, k.release_at as string | null]))

  const popularPrizeRanking: PopularPrizeRankingItem[] = (interests ?? [])
    .map(i => {
      const prize = prizeMap[i.prize_id]
      if (!prize) return null
      // 未発売のくじには二次流通が存在しないため、相場データが付いていても
      // ランキングには出さない（ラベルなど誤情報の露出を避ける）。
      // さらに発売から30日より前のくじは定番として延々と居座ってしまうため除外し、
      // 直近発売のくじだけで「今人気の賞」を見せる。
      const releaseAt = kujiReleaseMap[prize.kuji_id]
      if (!releaseAt || releaseAt > today || releaseAt < thirtyDaysAgo) return null
      // 相場はくじページの「買うなら」と同じ値（freshValue：60日以内、販売価格と落札が5倍以上ずれていたら出さない）。
      // 以前は販売価格か落札をそのまま出していて、誤って取った値も出ていた（2026-12 の作り直しで揃えた）。
      const fresh = freshValue(prize)
      const currentPrice = fresh?.value ?? null
      const priceUpdatedAt = fresh?.updatedAt ?? null
      return {
        ...prize,
        checkCount: i.check_count as number,
        kujiTitle: kujiTitleMap[prize.kuji_id] ?? '',
        currentPrice,
        priceUpdatedAt,
      }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .slice(0, 30)

  // ── 週間急上昇: kuji_views_daily の直近スナップショットの差分 ──────────────
  // kuji_views自体はタイムスタンプを持たない累積カウンタのため、日次スナップショット
  // （kuji_views_daily）の中で一番古い値と一番新しい値の差分を「今週の伸び」とする。
  const tenDaysAgoDate = new Date()
  tenDaysAgoDate.setDate(tenDaysAgoDate.getDate() - 10)
  const tenDaysAgo = tenDaysAgoDate.toISOString().slice(0, 10)

  // Supabase(PostgREST)は1リクエストあたり最大1,000行で、.limit()では超えられない
  // （サーバー側のmax-rows設定）。kuji総数×10日分で1,000行を超えるため、.range()で
  // ページングしないと直近日付が静かに切れて「最新」が古くなる。
  const dailySnapshots: Array<{ kuji_id: number; view_count: number; recorded_at: string }> = []
  for (let page = 0; page < 10; page++) {
    const { data: batch } = await supabase
      .from('kuji_views_daily')
      .select('kuji_id, view_count, recorded_at')
      .gte('recorded_at', tenDaysAgo)
      .order('recorded_at', { ascending: true })
      .range(page * 1000, page * 1000 + 999)
    if (!batch || batch.length === 0) break
    dailySnapshots.push(...batch)
    if (batch.length < 1000) break
  }

  const firstSeen: Record<number, number> = {}
  const lastSeen: Record<number, number> = {}
  for (const row of dailySnapshots ?? []) {
    const kujiId = row.kuji_id as number
    if (!(kujiId in firstSeen)) firstSeen[kujiId] = row.view_count as number
    lastSeen[kujiId] = row.view_count as number
  }

  const weeklyDeltas = Object.keys(lastSeen)
    .map(idStr => {
      const id = Number(idStr)
      return { kujiId: id, delta: lastSeen[id] - (firstSeen[id] ?? 0) }
    })
    .filter(d => d.delta > 0)
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 50)

  const weeklyKujiIds = weeklyDeltas.map(d => d.kujiId)
  const { data: weeklyKujiList } = weeklyKujiIds.length > 0
    ? await supabase.from('kuji').select('id, title, price, image_url, banner_url, release_at').in('id', weeklyKujiIds)
    : { data: [] as Array<{ id: number; title: string; price: number; image_url: string | null; banner_url: string | null; release_at: string | null }> }

  const weeklyKujiMap = Object.fromEntries((weeklyKujiList ?? []).map(k => [k.id, k]))

  const weeklyRanking: WeeklyRankingItem[] = weeklyDeltas
    .map(d => {
      const kuji = weeklyKujiMap[d.kujiId]
      if (!kuji) return null
      if (!kuji.release_at || kuji.release_at > today) return null
      return { id: kuji.id, title: kuji.title, price: kuji.price, image_url: kuji.image_url, banner_url: kuji.banner_url, delta: d.delta }
    })
    .filter((r): r is NonNullable<typeof r> => r !== null)
    .slice(0, 20)

  // ── 発売前注目: 未発売くじを閲覧数順に（相場は出さず、閲覧数だけで見せる）──
  const { data: upcomingKuji } = await supabase
    .from('kuji')
    .select('id, title, price, image_url, banner_url, release_at')
    .gt('release_at', today)

  const upcomingIds = (upcomingKuji ?? []).map(k => k.id)
  const { data: upcomingViews } = upcomingIds.length > 0
    ? await supabase.from('kuji_views').select('kuji_id, view_count').in('kuji_id', upcomingIds)
    : { data: [] as Array<{ kuji_id: number; view_count: number }> }

  const upcomingViewMap = Object.fromEntries((upcomingViews ?? []).map(v => [v.kuji_id, v.view_count as number]))

  const upcomingRanking: UpcomingRankingItem[] = (upcomingKuji ?? [])
    .map(k => ({ ...k, viewCount: upcomingViewMap[k.id] ?? 0 }))
    .filter(k => k.viewCount > 0)
    .sort((a, b) => b.viewCount - a.viewCount)
    .slice(0, 20)

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://kujinone.com' },
      { '@type': 'ListItem', position: 2, name: '人気ランキング', item: 'https://kujinone.com/ranking/wanted' },
    ],
  }

  return (
    <main className="kj-text bg-ground">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />

      {/* 2026-12 の作り直し：上は墨色の帯（くじページと同じ） */}
      <header className="bg-sumi text-white px-4 pt-3 pb-5">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF] mb-2.5">
          <Link href="/" className="hover:text-white">ホーム</Link>
          <span aria-hidden="true">›</span>
          <span className="text-[#D6D3D1]">ランキング</span>
        </nav>
        <h1 className="font-maru font-black text-[26px] leading-tight">人気ランキング</h1>
        <p className="mt-1 text-[13px] text-[#D6D3D1]">いま狙われているくじと賞</p>
      </header>

      <RankingTabs popularPrizeRanking={popularPrizeRanking} weeklyRanking={weeklyRanking} upcomingRanking={upcomingRanking} today={today} />
    </main>
  )
}
