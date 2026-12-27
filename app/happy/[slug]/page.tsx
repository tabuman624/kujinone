import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { jaFullDate, shortDate, todayJst, weekdayLabel } from '../../lib/jst'
import { OG_BASE, OG_IMAGE } from '../../lib/siteMeta'
import { IP_NAMES } from '../../lib/ipGroups'
import GradeTag from '../../components/GradeTag'
import RelDays from '../../schedule/RelDays'
import {
  HAPPY_BRAND, HAPPY_LABEL, displayTitle, freshAuction, getHappyKuji, ipSlugForSeries, isIndexable, listHappyKuji,
} from '../../lib/otherKuji'

// Happyくじのくじページ（2026-12-27）。データは app/lib/otherKuji.ts を参照。
// 載せるのは事実だけ（名前・発売日・値段・店・賞の等級と名前と全何種）。説明文は載せず、公式の商品ページへリンクする。
// 画像は一番くじのページと同じく、公式のサーバーからそのまま表示する（オーナーが決めた運用）。
// 相場は、ヤフオクで売れた値段（update-prices が other_prizes に入れる）。
// revalidate を1日にしている理由は app/api/cron/revalidate-changed/route.ts を参照（変わったくじはそこで作り直す）。
export const revalidate = 86400
// 新しいくじは毎日の取り込みで増えるので、知らない slug も初めて開かれたときに作る（無ければ 404）
export const dynamicParams = true

export async function generateStaticParams() {
  const { data, error } = await supabase.from('other_kuji').select('slug').eq('brand', HAPPY_BRAND)
  if (error || !data) return []
  return data.map(k => ({ slug: k.slug as string }))
}

// 全角を2、半角を1として数える（くじページと同じ。検索結果で見切れない長さの目安は全角32文字）
function weightedLength(str: string): number {
  let len = 0
  for (const ch of str) len += ch.charCodeAt(0) > 255 ? 2 : 1
  return len
}
function fitTitle(base: string, suffixes: string[]): string {
  for (const s of suffixes) {
    if (weightedLength(base + s) <= 64) return base + s
  }
  return base + suffixes[suffixes.length - 1]
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const found = await getHappyKuji(slug)
  if (!found) return {}
  const { kuji, prizes } = found
  const today = todayJst()
  const upcoming = !!kuji.release_at && kuji.release_at > today
  const hasPrice = prizes.some(p => freshAuction(p, today) != null)

  // 古いくじは公式の名前に「Happyくじ」が入っていないことがあるので、題名と説明文では頭に付ける
  const name = kuji.title.includes(HAPPY_LABEL) ? kuji.title : `${HAPPY_LABEL} ${kuji.title}`
  // 発売前は「作品名 Happyくじ 発売日」で探されるので発売日を入れる。相場があるときだけ「相場」を付ける
  const title = upcoming
    ? fitTitle(name, [`｜${shortDate(kuji.release_at!)}発売・ラインナップ`, `｜${shortDate(kuji.release_at!)}発売`])
    : fitTitle(name, hasPrice ? ['｜ラインナップ・相場', '｜ラインナップ'] : ['｜ラインナップ', ''])

  const when = kuji.release_at ? `${jaFullDate(kuji.release_at)}発売${upcoming ? '予定' : ''}` : '発売日未定'
  const top = prizes.find(p => p.grade === 'A賞')
  const last = prizes.find(p => /^last/i.test(p.grade))
  const description = [
    `${name}（${when}${kuji.price ? `・1回${kuji.price}円` : ''}）の賞の一覧です。`,
    top ? `A賞は${top.name}` : '',
    top && last ? `、${last.grade}は${last.name}。` : top ? '。' : '',
    kuji.stores.length > 0 ? `買える店：${kuji.stores.slice(0, 3).join('、')}${kuji.stores.length > 3 ? 'など' : ''}。` : '',
  ].join('')

  return {
    title,
    description,
    alternates: { canonical: `/happy/${slug}` },
    openGraph: { title, description, url: `https://kujinone.com/happy/${slug}`, ...OG_BASE, images: [OG_IMAGE] },
    ...(isIndexable(kuji, hasPrice, today) ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function HappyKujiPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const found = await getHappyKuji(slug)
  if (!found) notFound()
  const { kuji, prizes } = found
  const today = todayJst()
  const upcoming = !!kuji.release_at && kuji.release_at > today
  const priced = prizes.map(p => ({ ...p, price: freshAuction(p, today) }))
  const hasPrice = priced.some(p => p.price != null)
  const ipSlug = ipSlugForSeries(kuji.series)
  const ipName = ipSlug ? IP_NAMES[ipSlug] : null
  const sameSeries = kuji.series
    ? (await listHappyKuji({ series: [kuji.series] })).filter(k => k.id !== kuji.id).slice(0, 5)
    : []

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://kujinone.com' },
      { '@type': 'ListItem', position: 2, name: '発売スケジュール', item: 'https://kujinone.com/schedule' },
      { '@type': 'ListItem', position: 3, name: kuji.title, item: `https://kujinone.com/happy/${slug}` },
    ],
  }

  return (
    <main className="kj-text bg-ground pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />

      <header className="bg-sumi text-white px-4 pt-3 pb-5">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF] mb-2.5 overflow-x-auto whitespace-nowrap">
          <Link href="/" className="hover:text-white">ホーム</Link>
          <span aria-hidden="true">›</span>
          <Link href="/schedule" className="hover:text-white">発売スケジュール</Link>
          <span aria-hidden="true">›</span>
          <span className="truncate text-[#D6D3D1]">{kuji.title}</span>
        </nav>
        {kuji.image_url && (
          <div className="rounded-md overflow-hidden bg-sumi-2">
            <Image
              src={kuji.image_url}
              alt={kuji.title}
              width={600}
              height={400}
              className="w-full h-[180px] object-contain"
              sizes="(max-width: 768px) 100vw, 640px"
              fetchPriority="high"
              loading="eager"
              unoptimized
            />
          </div>
        )}
        <h1 className="mt-3.5">
          <span className="flex items-center gap-2 text-xs font-normal text-[#BDB5AF]">
            {HAPPY_LABEL}
            {upcoming && <RelDays date={kuji.release_at!} variant="pill" />}
          </span>
          <span className="block mt-0.5 font-maru font-black text-[26px] leading-tight">{displayTitle(kuji.title)}</span>
        </h1>
        <div className="flex flex-wrap gap-x-5 gap-y-2 mt-2.5">
          <div>
            <div className="text-[11px] text-[#BDB5AF]">発売</div>
            <div className="text-[15px] font-bold">
              {kuji.release_at ? `${jaFullDate(kuji.release_at)}（${weekdayLabel(kuji.release_at)}）` : '未定'}
            </div>
          </div>
          {kuji.price != null && (
            <div>
              <div className="text-[11px] text-[#BDB5AF]">1回</div>
              <div className="text-[15px] font-bold">{kuji.price.toLocaleString()}円</div>
            </div>
          )}
        </div>
        {kuji.stores.length > 0 && (
          <p className="mt-2 text-xs text-[#E7E5E4]">
            <span className="text-[#BDB5AF] mr-2">買える店</span>
            {kuji.stores.join('、')}
          </p>
        )}
      </header>

      <section aria-labelledby="prizes-h" className="px-4 pt-5">
        <div className="flex items-baseline justify-between mb-2.5">
          <h2 id="prizes-h" className="font-maru font-black text-xl">{hasPrice ? '賞の一覧と相場' : '賞の一覧'}</h2>
          <span className="text-xs text-ink-2">全{prizes.length}賞</span>
        </div>
        <div className="bg-white border-[1.5px] border-line rounded-lg">
          <div className="flex justify-between gap-3 px-3.5 pt-2.5 pb-2 text-xs text-ink-2 border-b border-rule">
            <span>{hasPrice ? 'ヤフオクで売れた値段' : '賞の名前'}</span>
            {upcoming && <span>相場は発売のあと</span>}
          </div>
          <ul>
            {priced.map(p => (
              <li key={p.id} className="flex items-center gap-3 px-3.5 py-2.5 border-t border-rule first:border-t-0">
                {p.image_url ? (
                  <Image src={p.image_url} alt="" width={44} height={44} className="w-11 h-11 flex-shrink-0 object-cover rounded-md bg-thumb" unoptimized />
                ) : (
                  <span aria-hidden="true" className="w-11 h-11 flex-shrink-0 rounded-md bg-thumb" />
                )}
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5">
                    <GradeTag grade={p.grade} />
                    {p.kinds > 1 && <span className="text-[11px] text-ink-2">全{p.kinds}種</span>}
                  </div>
                  <p className="mt-1 font-maru font-bold text-sm leading-snug truncate">{p.name}</p>
                </div>
                {p.price != null && (
                  <span className="flex-shrink-0 font-maru font-black text-[15px] tabular-nums">¥{p.price.toLocaleString()}</span>
                )}
              </li>
            ))}
          </ul>
          <p className="px-3.5 py-3 border-t border-rule text-xs leading-relaxed text-ink-2">
            {upcoming
              ? '相場は、発売のあとに出します。ヤフオクで売れた値段です。'
              : hasPrice
                ? '相場は、ヤフオクで売れた値段（直近60日に取れたもの）です。'
                : '相場は、まだありません。'}
          </p>
        </div>
      </section>

      <section aria-labelledby="about-h" className="px-4 pt-6">
        <h2 id="about-h" className="font-maru font-black text-xl mb-2.5">このくじについて</h2>
        <div className="bg-white border-[1.5px] border-line rounded-lg">
          {kuji.stores.length > 0 && (
            <div className="px-3.5 pt-3.5 pb-3">
              <p className="text-xs font-bold text-ink-2 mb-2">買える店</p>
              <div className="flex flex-wrap gap-1.5">
                {kuji.stores.map(store => (
                  <span key={store} className="text-xs px-2.5 py-1 rounded bg-ground text-sumi">{store}</span>
                ))}
              </div>
            </div>
          )}
          <a
            href={kuji.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className={`flex items-center justify-between min-h-12 px-3.5 text-[13px] font-bold text-sumi hover:text-shu-ink ${kuji.stores.length > 0 ? 'border-t border-rule' : ''}`}
          >
            公式の商品ページ<span aria-hidden="true" className="text-shu-ink">↗</span>
          </a>
          {ipSlug && ipName && (
            <Link href={`/ip/${ipSlug}`} className="flex items-center justify-between min-h-12 px-3.5 border-t border-rule text-[13px] font-bold text-sumi hover:text-shu-ink">
              {ipName}のくじ（歴代・発売予定）<span aria-hidden="true" className="text-shu-ink">→</span>
            </Link>
          )}
          <p className="px-3.5 py-3 border-t border-rule text-xs leading-relaxed text-ink-2">
            発売日・値段・店・賞は、{HAPPY_LABEL}の公式サイトの掲載から取っています（毎日1回）。
          </p>
        </div>
      </section>

      {sameSeries.length > 0 && (
        <section aria-labelledby="same-h" className="px-4 pt-6">
          <h2 id="same-h" className="font-maru font-black text-xl mb-2.5">{kuji.series}の{HAPPY_LABEL}</h2>
          <div className="bg-white border-[1.5px] border-line rounded-lg">
            {sameSeries.map((k, i) => (
              <Link
                key={k.id}
                href={`/happy/${k.slug}`}
                className={`flex items-center justify-between gap-3 min-h-14 px-3.5 py-2.5 hover:text-shu-ink ${i > 0 ? 'border-t border-rule' : ''}`}
              >
                <span className="min-w-0">
                  <span className="block text-[13px] font-bold truncate">{k.title}</span>
                  <span className="block text-[11px] text-ink-2">
                    {k.release_at ? `${jaFullDate(k.release_at)}発売` : '発売日未定'}{k.price ? `・1回${k.price}円` : ''}
                  </span>
                </span>
                <span aria-hidden="true" className="text-shu-ink">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}
    </main>
  )
}
