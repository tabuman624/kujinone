import type { Metadata } from 'next'
import Image from 'next/image'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { jaFullDate, jaMonthDay, shortDate, todayJst, weekdayLabel } from '../../lib/jst'
import { OG_BASE, OG_IMAGE } from '../../lib/siteMeta'
import { IP_NAMES } from '../../lib/ipGroups'
import GradeTag from '../../components/GradeTag'
import AffiliateAnchor from '../../components/AffiliateAnchor'
import { mercariSearchUrl } from '../../lib/affiliate'
import { buildHappyMercariPrizeKeyword, buildHappyTitleKeyword } from '../../lib/searchKeyword'
import { CalendarLink } from '../../components/CalendarLink'
import RelDays from '../../schedule/RelDays'
import { happyGoogleHref, happyIcsHref } from '../../lib/ics'
import {
  HAPPY_BRAND, HAPPY_LABEL, displayTitle, freshAuction, getHappyKuji, happyName, ipSlugForSeries, isIndexable, listHappyKuji,
} from '../../lib/otherKuji'

// Happyくじのくじページ（2026-12-27）。データは app/lib/otherKuji.ts を参照。
// 載せるのは事実だけ（名前・発売日・値段・店・賞の等級と名前と全何種）。説明文は載せず、公式の商品ページへリンクする。
// 画像は一番くじのページと同じく、公式のサーバーからそのまま表示する（オーナーが決めた運用）。
// 相場は、ヤフオクで売れた値段（update-prices が other_prizes に入れる）。
// 一番くじのくじページと同じにしていること（2026-12-27）：共有したときの画像はくじの画像、賞の一覧の構造化データ（ItemList）、
// 賞がまだ無いときの題名・説明文・お知らせ、発売前の「発売日をカレンダーに」。
// 発売後は、賞を押すとメルカリ、下に「くじ全体をお店で探す【PR】」（メルカリ・駿河屋・Yahoo!）。説明文に相場（どれも一番くじと同じ）。
// 一番くじの賞の一覧の部品（PrizeBoard）は使わない。注目の数を賞の番号で数えていて、Happyくじの賞の番号は一番くじと重なるため。
// revalidate を1日にしている理由は app/api/cron/revalidate-changed/route.ts を参照（変わったくじはそこで作り直す）。
export const revalidate = 86400
// 発売から1週間は相場を毎日取っているので、まだ無ければ「集計中」と出す（一番くじの PENDING_MARKET_DAYS と同じ）
const PENDING_MARKET_DAYS = 7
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
  const hasPrizes = prizes.length > 0

  const name = happyName(kuji.title)
  // 発売前は「作品名 Happyくじ 発売日」で探されるので発売日を入れる。相場があるときだけ「相場」を付ける。
  // 賞がまだ無いときは「ラインナップ」を付けない（一番くじの buildUpcomingTitle と同じ）
  const date = upcoming ? `｜${shortDate(kuji.release_at!)}発売` : ''
  const title = upcoming
    ? fitTitle(name, hasPrizes ? [`${date}・ラインナップ`, date] : [date])
    : fitTitle(name, !hasPrizes ? [''] : hasPrice ? ['｜ラインナップ・相場', '｜ラインナップ'] : ['｜ラインナップ', ''])

  const when = kuji.release_at ? `${jaFullDate(kuji.release_at)}発売${upcoming ? '予定' : ''}` : '発売日未定'
  const top = prizes.find(p => p.grade === 'A賞')
  const last = prizes.find(p => /^l(ast|@st)賞$/i.test(p.grade))
  const storesText = kuji.stores.length > 0 ? `買える店：${kuji.stores.slice(0, 3).join('、')}${kuji.stores.length > 3 ? 'など' : ''}。` : ''
  // 相場があるときは、一番くじの説明文と同じく「A賞の中古相場は約◯円、Last賞は約◯円（M/D時点）」から始める。
  // A賞に相場が無いときは、相場のある最初の賞にする
  const priceItems = [[top, ...prizes].find(p => p && freshAuction(p, today) != null), last]
    .filter((p): p is (typeof prizes)[number] => !!p && freshAuction(p, today) != null)
    .filter((p, i, arr) => arr.findIndex(q => q.id === p.id) === i)
  const priceLatest = priceItems.map(p => p.auction_price_updated_at!).sort().at(-1)
  const description = priceItems.length > 0 && priceLatest
    ? `${name}の${priceItems.map((p, i) => `${p.grade}${i === 0 ? 'の中古相場' : ''}は約${freshAuction(p, today)!.toLocaleString()}円`).join('、')}（${jaMonthDay(priceLatest.slice(0, 10))}時点、ヤフオクの落札）。賞の一覧と、${kuji.release_at ? `${jaFullDate(kuji.release_at)}発売・` : ''}${kuji.price ? `1回${kuji.price}円・` : ''}買える店も載せています。`
    : hasPrizes
    ? [
        `${name}（${when}${kuji.price ? `・1回${kuji.price}円` : ''}）の賞の一覧です。`,
        top ? `A賞は${top.name}` : '',
        top && last ? `、${last.grade}は${last.name}。` : top ? '。' : '',
        storesText,
      ].join('')
    : `${name}（${when}${kuji.price ? `・1回${kuji.price}円` : ''}）。${storesText}賞品のラインナップは、公式の発表後にこのページへ追加します。`

  return {
    title,
    description,
    alternates: { canonical: `/happy/${slug}` },
    openGraph: {
      title,
      description,
      url: `https://kujinone.com/happy/${slug}`,
      ...OG_BASE,
      // 一番くじのくじページと同じく、くじの画像（無いときはサイトの画像）
      images: [kuji.image_url ? { url: kuji.image_url, alt: name } : OG_IMAGE],
    },
    ...(isIndexable(kuji, { hasPrice, hasPrizes }, today) ? {} : { robots: { index: false, follow: true } }),
  }
}

export default async function HappyKujiPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  const found = await getHappyKuji(slug)
  if (!found) notFound()
  const { kuji, prizes } = found
  const today = todayJst()
  const upcoming = !!kuji.release_at && kuji.release_at > today
  const released = !!kuji.release_at && kuji.release_at <= today
  const priced = prizes.map(p => ({ ...p, price: freshAuction(p, today) }))
  const hasPrice = priced.some(p => p.price != null)
  const ipSlug = ipSlugForSeries(kuji.series)
  const ipName = ipSlug ? IP_NAMES[ipSlug] : null
  const pendingNote = released && !hasPrice && (Date.parse(today) - Date.parse(kuji.release_at!)) / 86_400_000 <= PENDING_MARKET_DAYS
  // 発売後は、賞を押すとメルカリで探せる（一番くじの賞の一覧と同じ。link_label も同じ形）
  const prizeHref = (p: { grade: string; name: string }) =>
    released ? mercariSearchUrl(buildHappyMercariPrizeKeyword(kuji.title, p.grade, p.name)) : null
  const searchKeyword = buildHappyTitleKeyword(kuji.title)
  const marketLinks = [
    { label: 'メルカリ', href: mercariSearchUrl(searchKeyword), event: `相場まとめ_メルカリ_${kuji.title}` },
    { label: '駿河屋', href: `https://affiliate.suruga-ya.jp/modules/af/af_jump.php?user_id=5303&goods_url=https%3A%2F%2Fwww.suruga-ya.jp%2Fsearch%3Fsearch_word%3D${encodeURIComponent(searchKeyword)}`, event: `駿河屋で相場を見る【PR】_${kuji.title}` },
    { label: 'Yahoo!', href: `https://af.moshimo.com/af/c/click?a_id=5570999&p_id=1225&pc_id=1925&pl_id=18502&url=${encodeURIComponent(`https://shopping.yahoo.co.jp/search?p=${encodeURIComponent(searchKeyword)}`)}`, event: `Yahoo!ショッピングで見る【PR】_${kuji.title}` },
  ]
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
  // 賞の一覧（一番くじのくじページと同じ ItemList）
  const prizeListJsonLd = prizes.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${kuji.title} 賞品一覧`,
    numberOfItems: prizes.length,
    itemListElement: prizes.map((p, i) => ({ '@type': 'ListItem', position: i + 1, name: `${p.grade} ${p.name}` })),
  } : null

  return (
    <main className="kj-text bg-ground pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {prizeListJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(prizeListJsonLd) }} />
      )}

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

        {/* 発売前は、発売日をカレンダーに入れられるようにする（一番くじの KujiHero と同じ） */}
        {upcoming && (
          <div className="flex items-center gap-2 mt-3">
            <span className="text-[11px] text-[#BDB5AF] flex-shrink-0">発売日をカレンダーに</span>
            <CalendarLink
              href={happyGoogleHref(kuji.slug)}
              label="カレンダー_Happyくじ_Google"
              className="flex-1 flex items-center justify-center h-10 border-[1.5px] border-[#57534E] rounded-md text-[13px] font-bold text-white hover:border-white"
              newTab
            >
              Google
            </CalendarLink>
            <CalendarLink
              href={happyIcsHref(kuji.slug)}
              label="カレンダー_Happyくじ_iPhone"
              className="flex-1 flex items-center justify-center h-10 border-[1.5px] border-[#57534E] rounded-md text-[13px] font-bold text-white hover:border-white"
            >
              iPhone・Mac
            </CalendarLink>
          </div>
        )}
      </header>

      {prizes.length === 0 ? (
        // 賞がまだ無いとき（一番くじのくじページと同じ。発売済みで賞が無いときは、この枠を出さない）
        !released && (
          <section aria-labelledby="prizes-h" className="px-4 pt-5">
            <h2 id="prizes-h" className="font-maru font-black text-xl mb-2.5">賞の一覧</h2>
            <p className="p-4 bg-white border-[1.5px] border-line rounded-lg text-sm leading-relaxed text-ink-3">
              賞品は、公式で発表されたあとに載せます。<br />
              毎日確認しています。
            </p>
          </section>
        )
      ) : (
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
                  {(() => {
                    const inner = (
                      <>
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
                      </>
                    )
                    const href = prizeHref(p)
                    return href ? (
                      <AffiliateAnchor href={href} eventLabel={`相場まとめ_賞_メルカリ_${kuji.title}`} className="flex-1 min-w-0 flex items-center gap-3 min-h-11 text-sumi hover:text-shu-ink">
                        {inner}
                      </AffiliateAnchor>
                    ) : (
                      <div className="flex-1 min-w-0 flex items-center gap-3">{inner}</div>
                    )
                  })()}
                </li>
              ))}
            </ul>
            <p className="px-3.5 py-3 border-t border-rule text-xs leading-relaxed text-ink-2">
              {upcoming
                ? '相場は、発売のあとに出します。ヤフオクで売れた値段です。'
                : hasPrice
                  ? '相場は、ヤフオクで売れた値段（直近60日に取れたもの）です。'
                  : pendingNote
                    ? '相場は集計中です。'
                    : '相場は、まだありません。'}
              {released && <><br />賞を押すとメルカリで探せます【PR】</>}
            </p>
            {released && (
              <div className="border-t border-rule px-3 pt-2.5 pb-3">
                <p className="mb-2 text-xs font-bold text-ink-2">くじ全体をお店で探す【PR】</p>
                <div className="grid grid-cols-3 gap-1.5">
                  {marketLinks.map(l => (
                    <AffiliateAnchor key={l.label} href={l.href} eventLabel={l.event} className="flex items-center justify-center h-11 rounded-md bg-ground text-[13px] font-bold text-sumi hover:text-shu-ink">
                      {l.label}
                    </AffiliateAnchor>
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      )}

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
