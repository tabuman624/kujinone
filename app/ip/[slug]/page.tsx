import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getIpGroups, IP_INDEX_MIN_KUJI, IP_NAMES } from '../../lib/ipGroups'
import IpStats from './IpStats'
import IpPrizeRankings from './IpPrizeRankings'
import { OG_BASE, OG_IMAGE } from '../../lib/siteMeta'
import { jaFullDate, todayJst } from '../../lib/jst'
import KujiRow from '../../components/KujiRow'
import { supabase } from '../../lib/supabase'
import { freshAuctionValue } from '../../lib/priceFreshness'
import { TOP_GRADES } from '../../lib/oldKuji'
import { HAPPY_LABEL, HAPPY_MAKER, listHappyKuji, seriesForIp, type OtherKuji } from '../../lib/otherKuji'

// 「◯◯のHappyくじ」の枠で、最初から出す数（残りは「もっと見る」で開く。HTML には全部ある）
const HAPPY_SHOWN = 10

// 「歴代」の各くじに出す相場の賞。A賞が無い・取れていないときは、ラストワン賞→B賞→C賞の順に探す（2026-12-24）
const TOP_PRICE_ORDER = ['A賞', 'ラストワン賞', 'B賞', 'C賞']

// revalidateを1日にしている理由は app/api/cron/revalidate-changed/route.ts を参照。
// データ変化があったページはそのcronが個別に更新する。
export const revalidate = 86400

// パラメータはコード／リポジトリ内ファイル由来で、generateStaticParamsが全件を返す。
// 存在しないURL（botのアクセス等）の404がISRにキャッシュされWritesを生むのを防ぐため、未知のパラメータは即404にする。
export const dynamicParams = false

export async function generateStaticParams() {
  return Object.keys(IP_NAMES).map(slug => ({ slug }))
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const name = IP_NAMES[slug]
  if (!name) return {}
  const groups = await getIpGroups()
  const kujiList = groups[slug] ?? []
  const avgPrice = kujiList.length > 0 ? Math.round(kujiList.reduce((s, k) => s + k.price, 0) / kujiList.length) : null

  // 「ガンダム 一番くじ 予定」「ガンダム 一番くじ 歴代」「ホロライブ 一番くじ 最新」のように探されている（2026-11-15、3か月の検索データ）。
  // 以前は「一番くじ ${name} 一覧｜発売日・価格まとめ」で、作品名が後ろにあり、予定・歴代の語が無かった。
  const title = `${name}の一番くじ 歴代一覧と最新の発売予定`
  const today = todayJst()
  const next = kujiList.find(k => k.release_at != null && k.release_at > today) // kujiList は発売日の古い順
  const latest = [...kujiList].reverse().find(k => k.release_at != null && k.release_at <= today)
  const lead = next?.release_at
    ? `次は${jaFullDate(next.release_at)}発売『${next.title}』。`
    : latest?.release_at
      ? `最新は${jaFullDate(latest.release_at)}発売『${latest.title}』。`
      : ''
  const description = `${name}の一番くじ全${kujiList.length}種を新しい順にまとめています。${lead}${avgPrice ? `1回あたり平均${avgPrice}円。` : ''}各回の賞品・期待値・相場は詳細ページで確認できます。`

  // 取得に失敗して0件のときは noindex にしない（誤って検索から外さないため）。
  const thin = kujiList.length > 0 && kujiList.length < IP_INDEX_MIN_KUJI

  return {
    title,
    description,
    alternates: { canonical: `/ip/${slug}` },
    openGraph: { title, description, url: `https://kujinone.com/ip/${slug}`, ...OG_BASE, images: [OG_IMAGE] },
    ...(thin ? { robots: { index: false, follow: true } } : {}),
  }
}

export default async function IpDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const name = IP_NAMES[slug]
  if (!name) notFound()

  const groups = await getIpGroups()
  const kujiList = [...(groups[slug] ?? [])].reverse() // 新しい順

  const today = todayJst()
  const avgPrice = kujiList.length > 0 ? Math.round(kujiList.reduce((s, k) => s + k.price, 0) / kujiList.length) : null
  // 発売日の当日からは発売済み（くじページと同じ判定。発売日の0時台に revalidate-changed が更新する）
  const nextUpcoming = [...kujiList].reverse().find(k => k.release_at != null && k.release_at > today)

  // 「歴代」の各くじに、上位の賞の今の落札相場を1つ出す（2026-12-24）。
  // 歴代から前のくじを見に来る人が、どのくじに今いくらの値打ちがあるかを一覧でくらべられるようにする。
  // 値はくじページの「売るなら」「いまの相場」と同じヤフオクの落札（freshAuctionValue、60日以内）。
  // 発売から90日を過ぎたくじも、見られていれば上位の賞を月に1回取り直している（update-prices の⑥）。
  const releasedIds = kujiList.filter(k => k.release_at != null && k.release_at <= today).map(k => k.id)
  const topPriceByKuji = new Map<number, { grade: string; value: number }>()
  if (releasedIds.length > 0) {
    const { data: topPrizes } = await supabase
      .from('prizes')
      .select('kuji_id, grade, market_price, market_price_updated_at, auction_price_min, auction_price_updated_at')
      .in('kuji_id', releasedIds)
      .in('grade', TOP_GRADES)
    for (const grade of TOP_PRICE_ORDER) {
      for (const p of (topPrizes ?? []).filter(p => p.grade === grade)) {
        if (topPriceByKuji.has(p.kuji_id)) continue
        const fa = freshAuctionValue(p)
        if (fa) topPriceByKuji.set(p.kuji_id, { grade, value: fa.value })
      }
    }
  }
  // 上の囲みに出す、A賞の落札相場の幅（2弾以上で取れたときだけ。1弾なら一覧を見ればわかる）
  const aValues = [...topPriceByKuji.values()].filter(v => v.grade === 'A賞').map(v => v.value)
  const aRange = aValues.length >= 2 && Math.min(...aValues) < Math.max(...aValues) ? { min: Math.min(...aValues), max: Math.max(...aValues), count: aValues.length } : null

  // 同じ作品の Happyくじ（2026-12-27、app/lib/otherKuji.ts）。一番くじの題名・歴代・数字はそのままにして、下に別の枠で出す
  const happySeries = seriesForIp(slug)
  const happyList: OtherKuji[] = happySeries.length > 0 ? await listHappyKuji({ series: happySeries }) : []

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://kujinone.com' },
      { '@type': 'ListItem', position: 2, name: '作品から探す', item: 'https://kujinone.com/ip' },
      { '@type': 'ListItem', position: 3, name, item: `https://kujinone.com/ip/${slug}` },
    ],
  }

  const itemListJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${name}の一番くじ 歴代一覧`,
    numberOfItems: kujiList.length,
    itemListElement: kujiList.map((k, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      url: `https://kujinone.com/kuji/${k.id}`,
      name: k.title,
    })),
  }

  return (
    <main>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(itemListJsonLd) }} />

      <div className="bg-stone-800 px-6 py-8 text-white">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-xs text-stone-400 mb-3">
          <Link href="/" className="hover:text-white transition-colors press">ホーム</Link>
          <span className="mx-1">›</span>
          <Link href="/ip" className="hover:text-white transition-colors press">作品から探す</Link>
        </nav>
        <h1 className="text-xl font-black leading-snug">{name}の一番くじ</h1>
        <div className="flex gap-2 mt-2">
          <span className="text-xs bg-white/10 text-stone-300 px-2 py-0.5 rounded-full">全{kujiList.length}種</span>
          {avgPrice && <span className="text-xs bg-white/10 text-stone-300 px-2 py-0.5 rounded-full">平均{avgPrice}円/回</span>}
        </div>
        {nextUpcoming && (
          <p className="text-xs text-shu mt-3">次回は{jaFullDate(nextUpcoming.release_at!)}発売予定</p>
        )}
      </div>

      <IpStats kujiList={kujiList} aRange={aRange} />

      <div className="px-5 py-6 space-y-3">
        {topPriceByKuji.size > 0 && (
          <p className="text-xs text-stone-500">相場＝ヤフオクで売れた値段（直近60日に取れたもの）</p>
        )}
        {kujiList.map((kuji, i) => (
          <KujiRow
            key={kuji.id}
            kuji={kuji}
            isReleased={kuji.release_at != null && kuji.release_at <= today}
            index={i}
            topPrice={topPriceByKuji.get(kuji.id) ?? null}
          />
        ))}
      </div>

      {happyList.length > 0 && (
        <section aria-labelledby="happy-h" className="mx-5 py-6 border-t border-stone-200">
          <h2 id="happy-h" className="text-xs font-black text-stone-600 tracking-wider">{name}の{HAPPY_LABEL}</h2>
          <p className="text-xs text-stone-600 mt-1 mb-3">{HAPPY_LABEL}（{HAPPY_MAKER}）の発売分です。全{happyList.length}種。</p>
          <div className="space-y-2">
            {happyList.slice(0, HAPPY_SHOWN).map(k => <HappyRow key={k.id} kuji={k} today={today} />)}
          </div>
          {happyList.length > HAPPY_SHOWN && (
            <details className="mt-2">
              <summary className="cursor-pointer text-xs font-bold text-shu-ink py-2">もっと見る（ほかに{happyList.length - HAPPY_SHOWN}種）</summary>
              <div className="space-y-2 mt-1">
                {happyList.slice(HAPPY_SHOWN).map(k => <HappyRow key={k.id} kuji={k} today={today} />)}
              </div>
            </details>
          )}
        </section>
      )}

      <IpPrizeRankings kujiList={kujiList} />
    </main>
  )
}

// Happyくじの1行。一番くじの行（KujiRow）と同じ形。画像は公式のサーバーからそのまま表示し、無いときは「Happyくじ」の文字を置く
function HappyRow({ kuji, today }: { kuji: OtherKuji; today: string }) {
  const released = kuji.release_at != null && kuji.release_at <= today
  const date = kuji.release_at ? `${jaFullDate(kuji.release_at)}発売${released ? '' : '予定'}` : '発売日未定'
  return (
    <Link
      href={`/happy/${kuji.slug}`}
      className="flex items-center gap-4 p-4 bg-white border border-stone-200 rounded-xl card-hover hover:border-shu hover:shadow-md press"
    >
      {kuji.image_url ? (
        <div className="w-12 h-12 bg-[#EEF3FA] rounded-xl overflow-hidden flex-shrink-0">
          <Image src={kuji.image_url} alt={kuji.title} width={48} height={48} className="w-full h-full object-cover" sizes="48px" unoptimized />
        </div>
      ) : (
        <div className="w-12 h-12 rounded-xl bg-[#EEF3FA] flex items-center justify-center flex-shrink-0 text-center text-[9px] font-bold leading-tight text-[#1D5AA6]">
          Happy<br />くじ
        </div>
      )}
      <div className="flex-1 min-w-0">
        <span className={`text-xs px-2 py-0.5 rounded-full font-semibold ${released ? 'bg-stone-100 text-stone-500' : 'bg-shu-bg text-shu'}`}>{date}</span>
        <p className="text-sm font-bold text-stone-800 mt-0.5 truncate">{kuji.title}</p>
        {kuji.price != null && <p className="text-xs text-stone-500">{kuji.price}円/回</p>}
      </div>
      <svg xmlns="http://www.w3.org/2000/svg" className="w-4 h-4 text-stone-400 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" aria-hidden="true">
        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
      </svg>
    </Link>
  )
}
