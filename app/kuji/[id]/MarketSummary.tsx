import Link from 'next/link'
import AffiliateLink from '../../components/AffiliateLink'
import AffiliateAnchor from '../../components/AffiliateAnchor'
import BuybackLink from '../../components/BuybackLink'
import PriceTabs from './PriceTabs'
import PriceHeading from './PriceHeading'
import { mercariSearchUrl, surugayaKaitoriSearchUrl } from '../../lib/affiliate'
import { buildMercariPrizeKeyword, buildSurugayaKaitoriKeyword } from '../../lib/searchKeyword'
import { supabase } from '../../lib/supabase'
import { freshValue, freshAuctionValue, type PriceSource } from '../../lib/priceFreshness'
import { shortDate } from '../../lib/jst'
import { resaleBaseTitle } from '../../lib/resale'

// 発売後のくじページの上の方に出す、相場のまとめ（2026-11）。
// アフィリエイトのクリックの7割は発売後の人気くじのページからなのに、ボタンのある「相場を確認・購入する」欄は
// ページのかなり下（本文の約85%の位置）にあった。相場を探して来た人がすぐ答えを見られるよう、先に出す。
// 出すのは賞一覧の上から3つとラストワン賞。hololive のように賞の名前が「A賞」でないくじもあるため、名前ではなく並び順で選ぶ。
// 数字は賞一覧と同じ値（freshValue：取得から60日以内）。相場が無い賞は行ごと出さない。発売前と、相場が1つも無いくじには出さない。
// 相場には必ず取得日を添える（古い値を今の相場と誤解させないため）。説明の文は置かず、見出しの横に日付だけ出す。
// 下の「相場を確認・購入する」欄はそのまま残す。こちらのメルカリのボタンは eventLabel で区別して効果を測る。
//
// 再販売のくじは、発売前に「初回販売の相場」として元のくじの相場を同じ形で出す（2026-11、ポケモン30周年の再販売に向けて）。
// 再販売の賞は初回と同じ品物なので、いま中古で出回っているのは初回販売の分。発売後は、そのくじ自身の相場のまとめに切り替わる。
// 元のくじは発売から90日を過ぎると相場の自動更新が止まるため、update-prices の④で発売が近い再販売の元のくじを取り直している。
//
// 発売後のくじでは「買うなら／売るなら」を切り替えられる（sellTab、2026-11-28。売る導線の案B、MEASUREMENT_PLAN.md）。
// 売りたい人もほぼ全員このページに来るのに、売る道はページの一番下のボタン 1 つだけだった。
// 「売るなら」は全部の賞（引いた人が多く持つのは下位賞）。賞を押すと駿河屋の買取検索が開く。
// 数字はヤフオクの落札価格（2026-11-29）。買う側と同じ数字だと、売る人には売られている値段しか見えないため。
// 両方ある賞では、落札は売られている値段のおよそ8割（真ん中の値。発売90日以内の543賞、2026-11-29）。
// 買取価格の数字はうちには載せない（駿河屋を毎日読み取ることになるため）。下に「1点ずつ（メルカリの売り切れ）」と「まとめて（宅配買取）」。

const LAST_ONE = 'ラストワン賞'
const NOT_TOP = [LAST_ONE, 'その他']
const TOP_COUNT = 3

const num = { fontVariantNumeric: 'tabular-nums' as const }

type Prize = PriceSource & { grade: string; name: string }

export type FirstSale = { id: number; release_at: string; prizes: Prize[] }

// 発売前の再販売のくじについて、元のくじと賞の相場を読む。page.tsx の Promise.all から呼ぶ
// （子コンポーネントで await すると ISR の出力順が揺れるため、データはページでまとめて取る）。
export async function loadFirstSale(kuji: { id: number; title: string; release_at: string | null }): Promise<FirstSale | null> {
  const base = resaleBaseTitle(kuji.title)
  if (!base || !kuji.release_at) return null
  const { data: originals } = await supabase
    .from('kuji')
    .select('id, release_at')
    .eq('title', base)
    .lt('release_at', kuji.release_at)
    .order('release_at', { ascending: false })
    .limit(1)
  const original = originals?.[0]
  if (!original?.release_at) return null
  const { data: prizes } = await supabase
    .from('prizes')
    .select('grade, name, market_price, market_price_updated_at, auction_price_min, auction_price_updated_at')
    .eq('kuji_id', original.id)
    .order('sort_order', { ascending: true })
  return { id: original.id, release_at: original.release_at, prizes: prizes ?? [] }
}

// 各行は、その賞のメルカリ検索へのリンク（2026-11-15）。くじ全体の検索より、目当ての賞を探している人に近い結果が出る。
// アフィリエイトのリンクなので、行の下に【PR】を書く（ステマ規制）。
// 相場がまだ無い発売直後のくじは、pendingNote を出してメルカリのボタンだけ置く（発売日はアクセスもメルカリの成果もいちばん多い）。
export default function MarketSummary({
  prizes,
  kujiTitle,
  mercariHref,
  eventLabel,
  rowEventLabel,
  heading = '相場のまとめ / PRICE',
  source,
  pendingNote,
  sellTab,
}: {
  prizes: Prize[] // 賞一覧と同じ並び（sort_order 順）
  kujiTitle: string // 賞ごとのメルカリ検索のキーワードに使う
  mercariHref: string
  eventLabel: string
  rowEventLabel: string
  heading?: string
  source?: { href: string; label: string } // 相場の出どころのくじ（初回販売の相場のとき）
  pendingNote?: string // 相場がまだ無いときに出す一言。無ければ欄ごと出さない
  sellTab?: { mercariSoldHref: string } // 渡すと「買うなら／売るなら」の切り替えを出す（発売後のくじだけ）
}) {
  const top = prizes.filter(p => !NOT_TOP.includes(p.grade)).slice(0, TOP_COUNT)
  const lastOne = prizes.find(p => p.grade === LAST_ONE)
  const items = [...top, ...(lastOne ? [lastOne] : [])]
    .map(p => ({ grade: p.grade, name: p.name, fresh: freshValue(p) }))
    .filter((p): p is { grade: string; name: string; fresh: { value: number; updatedAt: string } } => p.fresh != null)
  if (items.length === 0 && !pendingNote) return null

  const latest = items.length > 0 ? items.map(p => p.fresh.updatedAt).sort().at(-1)! : null
  const buyDate = latest ? shortDate(latest) : null

  const buyPanel = (
    <>
      {items.length > 0 ? (
        <>
          <div className="space-y-1.5">
            {items.map((p, i) => (
              <AffiliateAnchor
                key={`${p.grade}-${i}`}
                href={mercariSearchUrl(buildMercariPrizeKeyword(kujiTitle, p.grade, p.name))}
                eventLabel={rowEventLabel}
                className="flex items-center justify-between gap-2 group"
              >
                <span className="text-xs text-stone-600 truncate group-hover:text-shu">【{p.grade}】{p.name}</span>
                <span className="text-sm font-bold text-stone-800 whitespace-nowrap" style={num}>
                  約¥{p.fresh.value.toLocaleString()}<span className="text-shu text-xs font-normal ml-1">↗</span>
                </span>
              </AffiliateAnchor>
            ))}
          </div>
          <p className="text-[10px] text-stone-400 mt-2">賞を押すとメルカリで探せます【PR】</p>
        </>
      ) : (
        <p className="text-xs text-stone-500">{pendingNote}</p>
      )}
      {source && (
        <Link href={source.href} className="inline-block mt-2 text-xs text-shu hover:underline">{source.label}</Link>
      )}
      <AffiliateLink
        href={mercariHref}
        rel="noopener noreferrer sponsored nofollow"
        className="mt-3 flex items-center gap-3 p-3 border rounded-xl bg-shu-bg border-shu text-shu press"
        label="メルカリで出品価格を見る【PR】"
        eventLabel={eventLabel}
      />
    </>
  )

  if (sellTab) {
    const sold = prizes.map(p => ({ ...p, sold: freshAuctionValue(p) }))
    const soldLatest = sold.map(p => p.sold?.updatedAt).filter((d): d is string => !!d).sort().at(-1)
    return (
      <div className="mb-6 anim-fade-up" style={{ animationDelay: '100ms' }}>
        <PriceTabs
          heading={heading}
          buyDate={buyDate}
          sellDate={soldLatest ? shortDate(soldLatest) : null}
          buy={buyPanel}
          sell={<SellPanel prizes={sold} kujiTitle={kujiTitle} mercariSoldHref={sellTab.mercariSoldHref} pendingNote={items.length === 0 ? pendingNote : undefined} />}
          sellEventLabel={`売るなら_${kujiTitle}`}
        />
      </div>
    )
  }

  return (
    <div className="mb-6 anim-fade-up" style={{ animationDelay: '100ms' }}>
      <PriceHeading heading={heading} date={buyDate} />
      <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">{buyPanel}</div>
    </div>
  )
}

// 「売るなら」の中身。落札価格が無い賞も行は出す（駿河屋の買取検索は数字が無くても使えるため）。
function SellPanel({
  prizes,
  kujiTitle,
  mercariSoldHref,
  pendingNote,
}: {
  prizes: Array<Prize & { sold: { value: number } | null }>
  kujiTitle: string
  mercariSoldHref: string
  pendingNote?: string
}) {
  return (
    <>
      {pendingNote && <p className="text-xs text-stone-500 mb-2">{pendingNote}</p>}
      <p className="text-[11px] text-stone-400 mb-1.5">ヤフオクで売れた値段</p>
      <div className="space-y-1.5">
        {prizes.map((p, i) => {
          return (
            <AffiliateAnchor
              key={`${p.grade}-${i}`}
              href={surugayaKaitoriSearchUrl(buildSurugayaKaitoriKeyword(kujiTitle, p.grade, p.name))}
              eventLabel={`売る_賞_駿河屋買取_${kujiTitle}`}
              className="flex items-center justify-between gap-2 group"
            >
              {/* 「その他」の賞は、名前に「F-1賞」などが入っている */}
              <span className="text-xs text-stone-600 truncate group-hover:text-blue-600">{p.grade === 'その他' ? p.name : `【${p.grade}】${p.name}`}</span>
              <span className="text-sm font-bold text-stone-800 whitespace-nowrap" style={num}>
                {p.sold ? `約¥${p.sold.value.toLocaleString()}` : '—'}<span className="text-blue-600 text-xs font-normal ml-1">↗</span>
              </span>
            </AffiliateAnchor>
          )
        })}
      </div>
      <p className="text-[10px] text-stone-400 mt-2">賞を押すと駿河屋の買取価格が見られます【PR】</p>
      <div className="border-t border-stone-200 mt-3 pt-3">
        <p className="text-[11px] font-black text-stone-500 mb-1.5">1点ずつ売る</p>
        <AffiliateLink
          href={mercariSoldHref}
          rel="noopener noreferrer sponsored nofollow"
          className="flex items-center gap-3 p-3 border rounded-xl bg-shu-bg border-shu text-shu press"
          label="メルカリで売れた値段を見る【PR】"
          sub="値付けの目安に。売り切れの出品だけを表示"
          eventLabel={`売る_メルカリ売り切れ_${kujiTitle}`}
        />
        <p className="text-[11px] font-black text-stone-500 mt-3 mb-1.5">まとめて売る</p>
        <BuybackLink eventLabel={`売る_フィギュア買取ネット_${kujiTitle}`} />
      </div>
    </>
  )
}
