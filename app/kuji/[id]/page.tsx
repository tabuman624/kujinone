import type { Metadata } from 'next'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { supabase } from '../../lib/supabase'
import { topPrizeValues, pageLastUpdated, type EvPrize } from './ExpectedValueSection'
import KujiViewTracker from './KujiViewTracker'
import KujiHero from './KujiHero'
import PrizeBoard, { type BoardPrize } from './PrizeBoard'
import BeforeDraw from './BeforeDraw'
import { loadPrizeSeries, type PrizeSeries } from './prizeSeries'
import { loadKujiData, loadFirstSale, daysBetween, isPartialLineup, ymLabel, MARKET_TRACKING_DAYS } from './kujiData'
import AffiliateAnchor from '../../components/AffiliateAnchor'
import BuybackLink from '../../components/BuybackLink'
import GradeTag from '../../components/GradeTag'
import { OLD_KUJI_DAYS, TOP_GRADES } from '../../lib/oldKuji'
import { buildTitleKeyword, buildMercariPrizeKeyword } from '../../lib/searchKeyword'
import { mercariSearchUrl, mercariSoldUrl } from '../../lib/affiliate'
import { ipSlugFor, IP_NAMES } from '../../lib/ipGroups'
import { freshValue, freshAuctionValue, lastDatedValue, lowerFreshValue, daysSince, type PriceSource } from '../../lib/priceFreshness'
import { formatPct } from '../../lib/priceTrend'
import { jaFullDate, jaMonthDay, shortDate, todayJst } from '../../lib/jst'
import { INDEXED_STORE_SLUGS, storeSlugForName } from '../../lib/storeGroups'
import { OG_BASE, X_HANDLE, X_URL } from '../../lib/siteMeta'

// revalidateを1日にしている理由は app/api/cron/revalidate-changed/route.ts を参照。
// データ変化があったページはそのcronが個別に更新する。
// sitemapのlastmodはDB直読みで独立。
export const revalidate = 86400
export const dynamicParams = true

// ビルド時に全件を静的生成する。Supabase取得に失敗した場合は空配列を返し、
// ビルド全体を失敗させない（sitemap-ip.xml等と異なり、このpage routeは失敗を握りつぶす方針）。
// dynamicParams=trueのため、ここに含まれなかったIDも初回アクセス時にオンデマンドで生成される。
export async function generateStaticParams() {
  const { data, error } = await supabase.from('kuji').select('id')
  if (error || !data) return []
  return data.map(k => ({ id: String(k.id) }))
}

// 全角文字は2、半角文字は1として数える。SERPでのタイトル見切れ(目安: 全角32文字前後)を避けるための簡易な表示幅換算。
function weightedLength(str: string): number {
  let len = 0
  for (const ch of str) len += ch.charCodeAt(0) > 255 ? 2 : 1
  return len
}

// 検索で実際に使われているのは「ラインナップ」（249表示・CTR約20%）で、「賞品一覧」はほぼ検索されていない（SEO監査v2 2-7）。
const TITLE_SUFFIXES = ['｜ラインナップ・相場・期待値', '｜ラインナップ・期待値', '｜期待値']
const TITLE_MAX_WEIGHTED_LENGTH = 64 // 全角32文字相当

// 商品名は公式の表記をそのまま優先し、削るのは後ろに付ける修飾語（suffix）から。
// 長いsuffixから順に試し、収まるものを使う。どれも収まらなければ fallback にする。
function fitTitle(kujiTitle: string, suffixes: string[], fallback: string): string {
  for (const suffix of suffixes) {
    const t = `${kujiTitle}${suffix}`
    if (weightedLength(t) <= TITLE_MAX_WEIGHTED_LENGTH) return t
  }
  return fallback
}

function buildKujiTitle(kujiTitle: string): string {
  return fitTitle(kujiTitle, TITLE_SUFFIXES, kujiTitle)
}

// 発売前のくじは、タイトルに発売日を入れる（2026-11）。
// 発売前は「作品名 一番くじ 2026」のように時期を含めて検索され、その検索は旧 /news（タイトル末尾が「｜10/17発売」）が
// 受けていた。/news を廃止したあと、くじページには発売日が無かった（GLAY：/news 167クリック、/kuji 3クリック、3か月）。
// 発売前は相場が無いので「相場」は付けない。賞品がまだ無いページは「ラインナップ」も付けない。
// 発売日になると revalidate-changed が再生成し、通常のタイトルに戻る。
function buildUpcomingTitle(kujiTitle: string, releaseAt: string, hasPrizes: boolean): string {
  const date = `｜${shortDate(releaseAt)}発売`
  const suffixes = hasPrizes ? [`${date}・ラインナップ・期待値`, `${date}・ラインナップ`, date] : [date]
  // 発売日だけは、長さを超えても付ける（見切れても検索の対象には入る）
  return fitTitle(kujiTitle, suffixes, `${kujiTitle}${date}`)
}

// 関連コラムは発売前後で読者の関心が違うので出し分ける（全ページ共通の7本固定から変更、2026-11）。
// タイトルは posts/*.md の frontmatter title と同じ文言にしている（記事タイトルを変えたらここも直す）。
const RELATED_POSTS_RELEASED = [
  { href: '/blog/kuji-vs-mercari', title: '一番くじはメルカリで買った方が安い？相場の調べ方と期待値で比較' },
  { href: '/blog/ichiban-kuji-sell-where', title: '一番くじの賞品を売るには？駿河屋・メルカリ・ヤフオク比較と高く売るコツ' },
  { href: '/blog/ichiban-kuji-price-drop', title: '一番くじ景品の相場はいつ下がる？値下がりのタイミングと賢い活用術' },
]
// 確率の記事は、「一番くじ a賞 確率」などの検索（3か月で約950表示・8〜9位・クリックほぼ0）に対して
// 表示0だった。くじページからリンクが無かったため、発売前のくじの関連コラムに入れる（2026-11-15）。
const RELATED_POSTS_UPCOMING = [
  { href: '/blog/ichiban-kuji-toha', title: '一番くじとは？仕組み・1回の値段・ハズレの有無を解説' },
  { href: '/blog/ichiban-kuji-probability', title: '一番くじの確率の計算方法｜A賞〜D賞・ラストワン賞の当たる確率を解説' },
  { href: '/blog/ichiban-kuji-last-one', title: '一番くじラストワン賞の狙い方とは？残り本数と費用の目安' },
  { href: '/blog/kitaichi-toha', title: '一番くじの期待値とは？計算方法をわかりやすく解説' },
]

// 相場のまとめで「集計中」と出す期間（発売日から何日目まで）。update-prices の①（発売7日以内は毎日）に合わせる
const PENDING_MARKET_DAYS = 7

// ── 発売から60日を超えたくじ（app/lib/oldKuji.ts。2026-12、オーナーと決めた） ──
// ページの上に「いまの相場」を出し、タイトルに相場の月、説明文にそのくじの数字を入れる。
// 相場はヤフオクの落札（売れた値段）。11/28 に、古いくじの相場は落札の価格にすると決めた。

// 「いま」と言える古さ（priceFreshness.ts の60日と同じ）
const NOW_STALE_DAYS = 60

type NowRow = { id: number; grade: string; name: string; start: number | null; value: number; pct: number | null; date: string }

// 「いまの相場」の行。上位の賞を A・B・C・ラストワンの順に、発売直後→直近の落札相場（robustTrend の中央値）で出す。
// 発売直後の記録が無い賞（price_history は 9/6 から）は、いまの落札相場だけを出す。60日より古い値は出さない。
// タイトル・説明文（generateMetadata）とページで同じ行を使う。
function buildNowRows(prizes: ({ id: number; grade: string; name: string } & PriceSource)[], series: PrizeSeries[]): NowRow[] {
  const trendById = new Map(series.map(s => [s.id, s.trend]))
  return TOP_GRADES.flatMap(g => prizes.filter(p => p.grade === g)).flatMap((p): NowRow[] => {
    const t = trendById.get(p.id)
    if (t?.status === 'ok' && daysSince(t.trend.to) <= NOW_STALE_DAYS) {
      return [{ id: p.id, grade: p.grade, name: p.name, start: Math.round(t.trend.startMedian), value: Math.round(t.trend.endMedian), pct: t.trend.pct, date: t.trend.to }]
    }
    const fa = freshAuctionValue(p)
    return fa ? [{ id: p.id, grade: p.grade, name: p.name, start: null, value: fa.value, pct: null, date: fa.updatedAt.slice(0, 10) }] : []
  })
}

// 古いくじのタイトル。相場の月は、出している値のいちばん新しい日の月（今月とは限らない。古い値に今月と書かない）
function buildOldKujiTitle(kujiTitle: string, latest: string): string {
  const y = latest.slice(0, 4)
  const m = Number(latest.slice(5, 7))
  return fitTitle(
    kujiTitle,
    [`｜相場（${y}年${m}月）・ラインナップ`, `｜相場（${m}月）・ラインナップ`, `｜相場（${y}年${m}月）`, `｜相場（${m}月）`, '｜相場'],
    kujiTitle,
  )
}

// 古いくじの説明文。ページの「いまの相場」と同じ数字（発売直後→直近の変化があればそれを、無ければラストワン賞の相場も）
function buildOldKujiDescription(kuji: { title: string; release_at: string | null }, rows: NowRow[]): string {
  const main = rows.find(r => r.pct != null) ?? rows[0]
  const released = kuji.release_at ? `${ymLabel(kuji.release_at)}発売` : ''
  const head = `${released}『${kuji.title}』の${main.grade}の落札相場は約${main.value.toLocaleString()}円（${jaMonthDay(main.date)}時点）。`
  let move = ''
  if (main.start != null && main.pct != null) {
    move = main.pct === 0
      ? `発売直後の約${main.start.toLocaleString()}円と同じくらいです。`
      : `発売直後の約${main.start.toLocaleString()}円から${Math.abs(main.pct)}%${main.pct > 0 ? '上がりました' : '下がりました'}。`
  } else {
    const lastOne = rows.find(r => r.grade === 'ラストワン賞' && r !== main)
    if (lastOne) move = `ラストワン賞は約${lastOne.value.toLocaleString()}円です。`
  }
  return `${head}${move}全賞品の相場と、発売当時のラインナップを掲載しています。`
}

// ▲▼の書き方（PrizeBoard の formatTrend と同じ。あちらはクライアントの部品なので、ここでは書き直す）
function formatArrow(pct: number): string {
  if (pct === 0) return '±0%'
  return pct > 0 ? `▲${pct}%` : `▼${Math.abs(pct)}%`
}

// 一番くじONLINEで売られるくじだけに出す、オンライン記事への導線。
// オンライン系の検索でラストワン記事が代わりに出ていて、オンライン記事は3か月表示0だったため（2026-11）。
const ONLINE_STORE_NAME = '一番くじONLINE'
const ONLINE_POST = { href: '/blog/ichiban-kuji-online', title: '一番くじオンラインのラストワン賞の狙い方と売り切れ対策' }

// 検索結果の説明文。以前は全ページ同じ定型文だったので、発売済みで中古相場（freshValue、60日以内）が
// 取れているくじは、上位賞とラストワン賞の相場を先頭に入れてページごとに違う中身にする（2026-11）。
// 数字はページ内の「上位賞の中古相場」「ラストワン賞」の表示と同じ値。
function buildDescription(
  kuji: { title: string; price: number; release_at: string | null; available_stores: unknown },
  prizes: EvPrize[],
  isReleased: boolean,
): string {
  if (!isReleased) return buildUpcomingDescription(kuji, prizes.length > 0)
  const prefix = kuji.release_at ? `${jaMonthDay(kuji.release_at)}発売『${kuji.title}』の` : `『${kuji.title}』の`
  const top = topPrizeValues(prizes, isReleased)[0] ?? null
  const lastOne = isReleased ? prizes.find(p => p.grade === 'ラストワン賞') : undefined
  const lastOneFresh = lastOne ? freshValue(lastOne) : null
  const items = [
    ...(top ? [{ grade: top.grade, ...top.fresh }] : []),
    ...(lastOneFresh ? [{ grade: 'ラストワン賞', ...lastOneFresh }] : []),
  ]
  if (items.length === 0) {
    return `${prefix}全賞品ラインナップと、1回${kuji.price}円で目当ての賞が当たるまでの平均費用、ロット買いの費用の目安。メルカリ・駿河屋の中古相場もあわせてチェックできます。`
  }
  const latest = items.map(i => i.updatedAt).sort().at(-1)!
  const prices = items
    .map((i, n) => `${i.grade}${n === 0 ? 'の中古相場' : ''}は約${i.value.toLocaleString()}円`)
    .join('、')
  return `${prefix}${prices}（${jaMonthDay(latest)}時点）。全賞品ラインナップ、目当ての賞が出るまでの平均回数、ロット買いの費用も掲載しています。`
}

// 発売前の説明文。旧 /news と同じく年から書く（「2026年12月19日発売」）。
// 発売前は相場が出ないので、相場には触れない。賞品がまだ無いときは、そう書く（ページの中身と合わせる）。
function buildUpcomingDescription(
  kuji: { title: string; price: number; release_at: string | null; available_stores: unknown },
  hasPrizes: boolean,
): string {
  const dated = kuji.release_at ? `${jaFullDate(kuji.release_at)}発売` : ''
  const stores: string[] = Array.isArray(kuji.available_stores) ? kuji.available_stores : []
  const storesText = stores.length > 0 ? `取扱店は${stores.slice(0, 3).join('・')}${stores.length > 3 ? 'など' : ''}。` : ''
  if (hasPrizes) {
    return `${dated}『${kuji.title}』の全賞品ラインナップと、1回${kuji.price}円で目当ての賞が当たるまでの平均回数・費用の目安。${storesText}`
  }
  return `${dated}『${kuji.title}』は1回${kuji.price}円。${storesText}賞品のラインナップは、公式の発表後にこのページへ追加します。`
}

export async function generateMetadata({ params }: { params: Promise<{ id: string }> }): Promise<Metadata> {
  const { id } = await params
  const [{ data: kuji }, { data: prizeRows, error: prizesError }] = await Promise.all([
    supabase.from('kuji').select('title, price, release_at, banner_url, image_url, available_stores').eq('id', id).single(),
    supabase
      .from('prizes')
      .select('id, grade, name, total, market_price, market_price_updated_at, auction_price_min, auction_price_updated_at')
      .eq('kuji_id', id)
      .order('sort_order', { ascending: true }),
  ])
  if (!kuji) return {}
  const noPrizes = !prizesError && prizeRows != null && prizeRows.length === 0
  const ogImage = kuji.banner_url || kuji.image_url || '/logo.png'
  // 発売済みかどうかはページ本体と同じ判定（日本時間の日付）にする。発売日の0時台に revalidate-changed が切り替える
  const today = todayJst()
  const isReleased = !!kuji.release_at && kuji.release_at <= today
  // 発売から60日を超えたくじは、上位の賞の落札相場が取れていれば、タイトルに相場の月、説明文にその数字を入れる
  let nowRows: NowRow[] = []
  if (isReleased && kuji.release_at && daysBetween(kuji.release_at, today) > OLD_KUJI_DAYS && prizeRows?.length) {
    const tops = prizeRows.filter(p => TOP_GRADES.includes(p.grade))
    nowRows = buildNowRows(tops, await loadPrizeSeries(tops, true, kuji.release_at))
  }
  const nowLatest = nowRows.map(r => r.date).sort().at(-1)
  const title = !isReleased && kuji.release_at
    ? buildUpcomingTitle(kuji.title, kuji.release_at, !noPrizes)
    : nowLatest
      ? buildOldKujiTitle(kuji.title, nowLatest)
      : buildKujiTitle(kuji.title)
  const description = nowLatest ? buildOldKujiDescription(kuji, nowRows) : buildDescription(kuji, prizeRows ?? [], isReleased)
  // 賞品が0件の発売前のくじは、検索に出す（2026-11-15、AdSense不承認のあと判断）。
  // ミセスやハリー・ポッターのような大型くじは、ラインナップの発表前から作品名と発売日で検索されるため。
  // 発売済みなのに賞品が0件のページは、データの取りこぼしで中身が埋まる見込みがないので、検索に出さない。
  // sitemap-kuji.xml も同じ条件にしている。賞品の取得に失敗したときは noindex にしない（誤って検索から外さないため）。
  const thin = noPrizes && isReleased
  return {
    title,
    description,
    alternates: { canonical: `/kuji/${id}` },
    ...(thin ? { robots: { index: false, follow: true } } : {}),
    openGraph: {
      title,
      description,
      url: `https://kujinone.com/kuji/${id}`,
      ...OG_BASE,
      images: [{ url: ogImage, alt: kuji.title }],
    },
  }
}

// 最新の取得日（M/D）
function latestDate(values: ({ updatedAt: string } | null | undefined)[]): string | null {
  const latest = values.filter((v): v is { updatedAt: string } => !!v).map(v => v.updatedAt).sort().at(-1)
  return latest ? shortDate(latest) : null
}

// くじページ（2026-12 の作り直し。キャンバス「くじページの新しい形」の案3）。
// 上から：墨色の帯（KujiHero）→ 賞の一覧（PrizeBoard。相場・売る・注目をまとめた）→ 引く前に（BeforeDraw）
// → このくじについて（買える店・公式・シリーズ・相場の説明）→ 引いた賞を売る → X → 関連コラム。
// 発売から60日を超えたくじ（app/lib/oldKuji.ts、2026-12）は、帯の下に「いまの相場」（＋シリーズの最新弾）を出し、
// 「引く前に」を「このくじについて」の下へ移す。タイトルに相場の月、説明文にそのくじの落札相場を入れる。
// それ以外のくじのタイトル・説明文・見出し（h1）の文字は今までと同じ。
// 確率の記事へのリンク（BeforeDraw）も 11/15 から測っているので残す。
export default async function KujiDetail({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params
  const { data: kuji } = await supabase.from('kuji').select('*').eq('id', id).single()
  const { data: prizes } = await supabase.from('prizes').select('*').eq('kuji_id', id).order('sort_order', { ascending: true })
  const today = todayJst()

  if (!kuji) notFound()

  // データはここでまとめて取得し、子は同期描画にする。
  // 子が個別にawaitすると、HTML内の出力順がSupabaseの応答順で毎回入れ替わり、
  // 内容が同じでもISR再生成のたびに「変更あり」と判定されWritesが発生するため。
  const isReleased = kuji.release_at <= today
  const prizeList = prizes ?? []
  const [kujiData, prizeSeries, firstSale] = await Promise.all([
    loadKujiData({ id: Number(id), price: kuji.price, release_at: kuji.release_at, product_id: kuji.product_id }),
    loadPrizeSeries(prizeList, isReleased, kuji.release_at),
    // 再販売のくじは、発売前だけ初回販売の相場を出す（kujiData.ts の loadFirstSale）
    isReleased ? null : loadFirstSale({ id: Number(id), title: kuji.title, release_at: kuji.release_at }),
  ])
  // 相場の説明：このくじの上の賞の頑健な変化が出せればそれを、無ければサイト全体の集計を書く。
  // ％だけでなく、発売直後と直近の値段（中央値）も出す（12/1 より前の「¥5,500 → ¥3,850」の形に戻した、2026-12-15）
  const ownTrends = TOP_GRADES.flatMap(g => prizeSeries.filter(s => s.grade === g))
    .flatMap(s => (s.trend.status === 'ok' ? [{ id: s.id, grade: s.grade, ...s.trend.trend }] : []))
  const trendFrom = ownTrends.map(t => t.from).sort()[0]
  const trendTo = ownTrends.map(t => t.to).sort().at(-1)
  const trendById = new Map(prizeSeries.map(s => [s.id, s.trend.status === 'ok' ? s.trend.trend.pct : null]))

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://kujinone.com' },
      { '@type': 'ListItem', position: 2, name: '発売スケジュール', item: 'https://kujinone.com/schedule' },
      { '@type': 'ListItem', position: 3, name: kuji.title, item: `https://kujinone.com/kuji/${id}` },
    ],
  }

  // Product/Offerは実態と合わないため削除済み（当サイトは販売主体ではない）。
  // 代わりに賞品一覧をItemListとしてマークアップする。
  const prizeListJsonLd = prizeList.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: `${kuji.title} 賞品一覧`,
    numberOfItems: prizeList.length,
    itemListElement: prizeList.map((p, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: `${p.grade} ${p.name}`,
    })),
  } : null

  const searchKeyword = buildTitleKeyword(kuji.title)

  // freshValue()で60日以内・両相場の食い違いガードを通す（priceFreshness.ts参照）。
  const pricePoints = prizeList
    .map(p => freshValue(p)?.value)
    .filter((v): v is number => v != null)
  const priceRangeText = pricePoints.length > 0
    ? `現在の相場は約¥${Math.min(...pricePoints).toLocaleString()}〜¥${Math.max(...pricePoints).toLocaleString()}です。`
    : ''

  const availableStores: string[] = Array.isArray(kuji.available_stores) ? kuji.available_stores : []

  // 既知IP（2件以上のくじを持つ作品、/ip/[slug]参照）のみシリーズページへの導線を出す。
  const ipSlug = kuji.product_id ? ipSlugFor(kuji.product_id) : null
  const ipName = ipSlug ? IP_NAMES[ipSlug] : null
  // 前の弾との1回の値段のくらべ（12/1 の作り直しで外れていたのを戻した、2026-12-15）
  const prevKuji = kujiData.series?.past[0] ?? null
  const priceDiff = prevKuji ? kuji.price - prevKuji.price : 0

  // 発売から90日を過ぎると相場の自動更新が止まる。そのくじは「最後に取れた相場」を出す
  // （上位の賞だけは、見られているくじなら月に1回ほど取り直す。update-prices の⑥）
  const daysSinceRelease = isReleased && kuji.release_at ? daysBetween(kuji.release_at, today) : null
  const trackingEnded = daysSinceRelease != null && daysSinceRelease > MARKET_TRACKING_DAYS
  // 発売から60日を超えたくじ：上に「いまの相場」を出し、「引く前に」は下へ、シリーズの最新弾は上へ（app/lib/oldKuji.ts）
  const isOld = daysSinceRelease != null && daysSinceRelease > OLD_KUJI_DAYS
  const nowRows = isOld ? buildNowRows(prizeList, prizeSeries) : []
  const nowLatest = nowRows.map(r => r.date).sort().at(-1)
  const showNow = nowRows.length > 0
  const latestKuji = kujiData.series?.latest ?? null

  // ── 賞の一覧 ──
  const firstSaleByGrade = new Map((firstSale?.prizes ?? []).map(p => [p.grade, p]))
  const buyValues = prizeList.map(p => {
    if (!isReleased) {
      const fs = firstSaleByGrade.get(p.grade)
      return fs ? freshValue(fs) : null
    }
    return freshValue(p) ?? (trackingEnded ? lastDatedValue(p) : null)
  })
  const sellValues = prizeList.map(p => (isReleased ? freshAuctionValue(p) : null))
  const hasBuyValues = buyValues.some(v => v != null)
  const boardPrizes: BoardPrize[] = prizeList.map((p, i) => {
    const keyword = buildMercariPrizeKeyword(kuji.title, p.grade, p.name)
    return {
      id: p.id,
      grade: p.grade,
      name: p.name,
      kinds: p.total ?? null,
      imageUrl: p.image_url ?? null,
      buy: buyValues[i]?.value ?? null,
      sell: sellValues[i]?.value ?? null,
      trend: isReleased ? trendById.get(p.id) ?? null : null,
      // 発売前は、初回販売の相場がある賞だけメルカリへ
      buyHref: isReleased || buyValues[i] ? mercariSearchUrl(keyword) : null,
      sellHref: isReleased ? mercariSoldUrl(keyword) : null,
    }
  })
  const buyLabel = isReleased
    ? trackingEnded && !prizeList.some(p => freshValue(p))
      ? '最後に取れた相場'
      : 'お店で売られている値段'
    : firstSale && hasBuyValues
      ? `初回販売（${firstSale.release_at.slice(0, 4)}年${Number(firstSale.release_at.slice(5, 7))}月発売）の相場`
      : '値段は発売後に出ます'
  // 発売から1週間は相場を毎日取っているので、まだ無ければ「集計中」と出す
  const pendingNote = isReleased && !hasBuyValues && kuji.release_at && daysBetween(kuji.release_at, today) <= PENDING_MARKET_DAYS
    ? '相場は集計中です。'
    : undefined
  const grades = [...new Set(prizeList.map(p => p.grade))]
  const partial = !isReleased && isPartialLineup(grades)

  // 「くじ全体をお店で探す」。link_label は今までの下の「相場を確認・購入する」と同じ（メルカリは上の相場のまとめと同じ）
  const marketLinks = [
    { label: 'メルカリ', href: mercariSearchUrl(searchKeyword), event: `相場まとめ_メルカリ_${kuji.title}` },
    { label: '駿河屋', href: `https://affiliate.suruga-ya.jp/modules/af/af_jump.php?user_id=5303&goods_url=https%3A%2F%2Fwww.suruga-ya.jp%2Fsearch%3Fsearch_word%3D${encodeURIComponent(searchKeyword)}`, event: `駿河屋で相場を見る【PR】_${kuji.title}` },
    { label: 'Yahoo!', href: `https://af.moshimo.com/af/c/click?a_id=5570999&p_id=1225&pc_id=1925&pl_id=18502&url=${encodeURIComponent(`https://shopping.yahoo.co.jp/search?p=${encodeURIComponent(searchKeyword)}`)}`, event: `Yahoo!ショッピングで見る【PR】_${kuji.title}` },
  ]
  const buyFooter = isReleased ? (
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
  ) : firstSale && hasBuyValues ? (
    <div className="border-t border-rule px-3 py-1">
      <Link href={`/kuji/${firstSale.id}`} className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">
        初回販売（{firstSale.release_at.slice(0, 4)}年{Number(firstSale.release_at.slice(5, 7))}月発売）のページ
      </Link>
    </div>
  ) : undefined
  const sellFooter = isReleased ? (
    <div className="border-t border-rule px-3 pt-2.5 pb-3">
      <p className="mb-2 text-xs font-bold text-ink-2">まとめて売る</p>
      <BuybackLink tone="plain" eventLabel={`売る_フィギュア買取ネット_${kuji.title}`} />
    </div>
  ) : undefined

  // ── 引く前に ──
  const total = kuji.total_count && kuji.total_count > 0 ? kuji.total_count : null
  const lastOne = prizeList.find(p => p.grade === 'ラストワン賞')
  const lastUpdated = pageLastUpdated(kuji.updated_at, prizeList as EvPrize[])
  // 発売から60日を超えたくじは、店で引く人向けの「引く前に」を「このくじについて」の下へ移す（HTML には残す）
  const beforeDraw = total ? (
    <BeforeDraw
      kujiId={Number(id)}
      price={kuji.price}
      totalCount={total}
      assumed={kuji.total_count_source !== 'measured'}
      hasLastOne={!!lastOne}
      lastOneMarket={lastOne && isReleased ? lowerFreshValue(lastOne) : null}
    />
  ) : null
  const hasNowTrend = nowRows.some(r => r.pct != null)
  // シリーズの最新弾（古いくじでは「いまの相場」の下、それ以外は「このくじについて」の中）
  const latestKujiLink = latestKuji ? (
    <Link href={`/kuji/${latestKuji.id}`} className="flex items-center justify-between gap-3 mx-3.5 py-2 border-t border-rule hover:text-shu-ink">
      <span className="min-w-0">
        <span className="block text-[11px] font-bold text-shu-ink">このシリーズの最新弾</span>
        <span className="block text-xs font-bold truncate">{latestKuji.title}</span>
        <span className="block text-[11px] text-ink-2 tabular-nums">
          {latestKuji.release_at ? `${ymLabel(latestKuji.release_at)}${latestKuji.release_at > today ? '発売予定' : '発売'}` : '発売日未定'}・1回{latestKuji.price.toLocaleString()}円
        </span>
      </span>
      <span aria-hidden="true" className="text-shu-ink text-sm">→</span>
    </Link>
  ) : null

  return (
    <main className="kj-text bg-ground pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {prizeListJsonLd && (
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(prizeListJsonLd) }} />
      )}
      <KujiViewTracker kujiId={Number(id)} />

      <KujiHero kuji={kuji} stores={availableStores} isReleased={isReleased} today={today} />

      {/* 発売から60日を超えたくじの「いまの相場」（2026-12）。上位の賞の、発売直後→直近の落札相場 */}
      {showNow && (
        <section aria-labelledby="now-h" className="px-4 pt-5">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 id="now-h" className="font-maru font-black text-xl">いまの相場</h2>
            {nowLatest && <span className="text-xs text-ink-2 tabular-nums">{shortDate(nowLatest)}時点</span>}
          </div>
          <div className="bg-white border-[1.5px] border-line rounded-lg">
            <div className="flex justify-between gap-3 px-3 pt-2.5 pb-2 text-xs text-ink-2">
              <span>ヤフオクで売れた値段</span>
              {hasNowTrend && <span className="flex-shrink-0">発売直後 → 直近</span>}
            </div>
            {/* 行を押すと、その賞をメルカリで探す（下の賞の一覧と同じ。ボタンの名前は「いまの相場_」で分けて数える、2026-12-24） */}
            {nowRows.map(r => (
              <AffiliateAnchor
                key={r.id}
                href={mercariSearchUrl(buildMercariPrizeKeyword(kuji.title, r.grade, r.name))}
                eventLabel={`いまの相場_賞_メルカリ_${kuji.title}`}
                className="flex items-center gap-2.5 min-h-[52px] px-3 py-2 border-t border-rule text-sumi"
              >
                <span className="flex-1 min-w-0">
                  <GradeTag grade={r.grade} />
                  <span className="block mt-[3px] text-[13.5px] font-bold leading-snug truncate">{r.name}</span>
                </span>
                <span className="flex-shrink-0 text-right whitespace-nowrap tabular-nums">
                  {r.start != null ? (
                    <span className="text-[11px] text-ink-2 mr-1">¥{r.start.toLocaleString()} →</span>
                  ) : (
                    <span className="text-[10px] text-ink-2 mr-px">約</span>
                  )}
                  <span className="font-maru font-black text-base">¥{r.value.toLocaleString()}</span>
                </span>
                {hasNowTrend && (
                  <span
                    className="flex-shrink-0 w-11 text-right text-[11px] font-bold tabular-nums"
                    style={{ color: r.pct == null ? undefined : r.pct > 0 ? 'var(--color-shu-ink)' : r.pct < 0 ? 'var(--color-down)' : 'var(--color-ink-2)' }}
                  >
                    {r.pct != null ? formatArrow(r.pct) : ''}
                  </span>
                )}
                <span aria-hidden="true" className="flex-shrink-0 text-[11px] text-shu-ink">↗</span>
              </AffiliateAnchor>
            ))}
            <div className="border-t border-rule px-3 pt-2.5 pb-3 text-[11px] leading-relaxed text-ink-2">
              <p>賞を押すとメルカリで探せます【PR】</p>
              {hasNowTrend && <p>発売直後と直近は、それぞれ3回分の記録の中央値です。</p>}
              <p>ほかの賞は、下の一覧の「売るなら」にあります。</p>
            </div>
            {latestKujiLink && <div className="pb-1">{latestKujiLink}</div>}
          </div>
        </section>
      )}

      {prizeList.length > 0 ? (
        <section aria-labelledby="prizes-h" className="px-4 pt-5">
          <div className="flex items-baseline justify-between mb-2.5">
            {/* 発売後は見出しに「相場」を入れる。「作品名 一番くじ 相場」がいちばんクリックの多い検索で、
                12/1 より前は「相場のまとめ」の見出しがあった（2026-12-15） */}
            <h2 id="prizes-h" className="font-maru font-black text-xl">{isReleased ? '賞の一覧と相場' : '賞の一覧'}</h2>
            <span className="text-xs text-ink-2">全{prizeList.length}賞</span>
          </div>
          <PrizeBoard
            prizes={boardPrizes}
            tabs={isReleased}
            buyLabel={buyLabel}
            buyDate={latestDate(buyValues)}
            sellDate={latestDate(sellValues)}
            buyNote={isReleased || hasBuyValues ? '賞を押すとメルカリで探せます【PR】' : null}
            sellNote="賞を押すとメルカリで売れた値段が見られます【PR】"
            rowEventLabel={`${isReleased ? '相場まとめ' : '初回相場'}_賞_メルカリ_${kuji.title}`}
            sellEventLabel={`売る_賞_メルカリ売り切れ_${kuji.title}`}
            tabEventLabel={`売るなら_${kuji.title}`}
            showShare={!isReleased && !hasBuyValues}
            pendingNote={pendingNote}
            buyFooter={buyFooter}
            sellFooter={sellFooter}
          />
          {partial && (
            <p className="mt-2 text-xs leading-relaxed text-ink-2">
              いま発表されているのは、{grades.join('・')}です。<br />
              残りの賞は、公式の発表のあとに自動で追加されます。
            </p>
          )}
        </section>
      ) : (
        !isReleased && (
          <section aria-labelledby="prizes-h" className="px-4 pt-5">
            <h2 id="prizes-h" className="font-maru font-black text-xl mb-2.5">賞の一覧</h2>
            <p className="p-4 bg-white border-[1.5px] border-line rounded-lg text-sm leading-relaxed text-ink-3">
              賞品は、公式で発表されたあとに載せます。<br />
              毎日確認しています。
            </p>
          </section>
        )
      )}

      {!isOld && beforeDraw}

      <section aria-labelledby="about-h" className="px-4 pt-6">
        <h2 id="about-h" className="font-maru font-black text-xl mb-2.5">このくじについて</h2>
        <div className="bg-white border-[1.5px] border-line rounded-lg">
          {availableStores.length > 0 && (
            <div className="px-3.5 pt-3.5 pb-2">
              <p className="text-xs font-bold text-ink-2 mb-2">買える店</p>
              {/* 検索に出している取扱店ページ（INDEXED_STORE_SLUGS）がある店は、そのページへのリンクにする */}
              <div className="flex flex-wrap gap-1.5">
                {availableStores.map(store => {
                  const slug = storeSlugForName(store)
                  return slug && INDEXED_STORE_SLUGS.includes(slug) ? (
                    <Link key={store} href={`/store/${slug}`} className="text-xs px-2.5 py-1 rounded bg-ground text-sumi hover:text-shu-ink">
                      {store}
                    </Link>
                  ) : (
                    <span key={store} className="text-xs px-2.5 py-1 rounded bg-ground text-sumi">{store}</span>
                  )
                })}
              </div>
              {availableStores.includes(ONLINE_STORE_NAME) && (
                <Link href={ONLINE_POST.href} className="flex items-center justify-between gap-2 min-h-11 mt-1.5 hover:text-shu-ink">
                  <span className="min-w-0">
                    <span className="block text-xs font-bold text-ink-3">一番くじONLINEで引くなら</span>
                    <span className="block text-[11px] text-shu-ink">{ONLINE_POST.title}</span>
                  </span>
                  <span aria-hidden="true" className="text-shu-ink text-sm">→</span>
                </Link>
              )}
            </div>
          )}
          {kuji.source_url && (
            <a
              href={kuji.source_url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center justify-between min-h-12 px-3.5 border-t border-rule text-[13px] font-bold text-sumi hover:text-shu-ink"
            >
              公式の商品ページ<span aria-hidden="true" className="text-shu-ink">↗</span>
            </a>
          )}
          {ipName && (
            <div className="border-t border-rule">
              <Link href={`/ip/${ipSlug}`} className="flex items-center justify-between min-h-12 px-3.5 text-[13px] font-bold text-sumi hover:text-shu-ink">
                {ipName}の一番くじ（歴代・発売予定）<span aria-hidden="true" className="text-shu-ink">→</span>
              </Link>
              {kujiData.series && kujiData.series.past.length > 0 && (
                <div className="px-3.5 pb-2">
                  {prevKuji && (
                    <p className="pb-2 text-xs leading-relaxed text-ink-2 tabular-nums">
                      {priceDiff === 0 ? (
                        <>前の弾（{ymLabel(prevKuji.release_at)}）と同じ、1回{kuji.price.toLocaleString()}円です。</>
                      ) : (
                        <>
                          前の弾（{ymLabel(prevKuji.release_at)}）は1回{prevKuji.price.toLocaleString()}円。
                          <br />
                          今回は{kuji.price.toLocaleString()}円で、{Math.abs(priceDiff).toLocaleString()}円{priceDiff > 0 ? '上がりました' : '下がりました'}。
                        </>
                      )}
                    </p>
                  )}
                  {kujiData.series.past.map(k => (
                    <Link key={k.id} href={`/kuji/${k.id}`} className="flex items-center justify-between gap-3 py-2 border-t border-rule hover:text-shu-ink">
                      <span className="min-w-0">
                        <span className="block text-xs font-bold truncate">{k.title}</span>
                        <span className="block text-[11px] text-ink-2 tabular-nums">{ymLabel(k.release_at)}発売・1回{k.price.toLocaleString()}円</span>
                      </span>
                      <span aria-hidden="true" className="text-shu-ink text-sm">→</span>
                    </Link>
                  ))}
                </div>
              )}
              {!showNow && latestKujiLink}
            </div>
          )}
        </div>
        {/* 相場の説明。スマホで1文が1行に収まる長さで書く（2026-12、オーナーの指摘）。
            12/1 より前は文の頭にくじの名前があった（「『○○』の中古相場は…」）。1文1行のまま名前を戻すため、小見出しにした（2026-12-15） */}
        {isReleased && (
          <div className="mt-3 text-xs leading-relaxed text-ink-2 tabular-nums">
            <h3 className="mb-1 text-[13px] font-bold text-sumi">{kuji.title}の中古相場</h3>
            <p>中古の相場は、メルカリや駿河屋で確認できます。</p>
            {priceRangeText && <p>{priceRangeText}</p>}
            {/* 古いくじは、上の「いまの相場」に同じ数字があるので出さない */}
            {showNow ? null : ownTrends.length > 0 ? (
              <>
                <p className="mt-2">発売直後と直近の、落札相場です。</p>
                <ul>
                  {ownTrends.map(t => (
                    <li key={t.id}>
                      <span className="inline-block w-[6.5em]">{t.grade}</span>
                      ¥{Math.round(t.startMedian).toLocaleString()} → ¥{Math.round(t.endMedian).toLocaleString()}（{formatPct(t.pct)}）
                    </li>
                  ))}
                </ul>
                {trendFrom && trendTo && <p>{shortDate(trendFrom)}〜{shortDate(trendTo)}の記録をもとにしています。</p>}
              </>
            ) : (
              <p>くじのねの集計では、1週間後の相場は発売日の約9割です。</p>
            )}
            {trackingEnded && (
              <>
                <p>{MARKET_TRACKING_DAYS}日を過ぎたくじは、上位の賞だけを取り直します。</p>
                <p>取り直すのは、月に1回ほどです。</p>
              </>
            )}
          </div>
        )}
      </section>

      {isOld && beforeDraw}

      {isReleased && (
        <section aria-labelledby="sell-h" className="px-4 pt-6">
          <h2 id="sell-h" className="font-maru font-black text-xl mb-2.5">引いた賞を売る</h2>
          <BuybackLink tone="white" eventLabel={`買取_フィギュア買取ネット_${kuji.title}`} />
        </section>
      )}

      {/* 発売前のくじは、前日の「明日発売」の投稿（tools/x-posts）があることを伝える */}
      <p className="px-4 pt-6 text-xs leading-relaxed text-ink-2">
        {!isReleased && kuji.release_at ? '発売の前日に、Xでお知らせを投稿しています。' : '発売前日のお知らせと、毎週の集計をXで投稿しています。'}
        <br />
        <a href={X_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-shu-ink hover:underline">{X_HANDLE} をフォロー</a>
      </p>

      <section aria-labelledby="col-h" className="px-4 pt-6">
        <h2 id="col-h" className="font-maru font-black text-xl mb-2.5">関連コラム</h2>
        <div className="bg-white border-[1.5px] border-line rounded-lg">
          {(isReleased ? RELATED_POSTS_RELEASED : RELATED_POSTS_UPCOMING).map((post, i) => (
            <Link
              key={post.href}
              href={post.href}
              className={`flex items-center min-h-[52px] px-3.5 py-2 text-[13px] leading-snug text-sumi hover:text-shu-ink ${i > 0 ? 'border-t border-rule' : ''}`}
            >
              {post.title}
            </Link>
          ))}
        </div>
      </section>

      <p className="px-4 pt-5 text-[11px] text-ink-2">
        {lastUpdated && <>データ最終更新：{lastUpdated.slice(0, 10)}　</>}
        <Link href="/method" className="text-shu-ink hover:underline">計算方法の詳細</Link>
      </p>
    </main>
  )
}
