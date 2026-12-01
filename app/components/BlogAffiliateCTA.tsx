import AffiliateAnchor from './AffiliateAnchor'
import BuybackLink from './BuybackLink'

// コラムの本文のあとに置く、相場を調べる・売るための外のリンク（2026-12 の作り直しの見た目）。
// 本文で「相場と比べる」「買取」と書いている記事だけに出す（app/blog/[slug]/page.tsx の COMPARE_CTA_SLUGS・SELL_CTA_SLUGS）。
// 相場のリンクは、特定の商品に紐づかないので、一般のキーワードで開く。link_label は前と同じ（〜_blog）。
// 駿河屋のアフィリエイトは管理画面が止まったままで、報酬が出ているか確かめられない（くじページの 8275835 と同じ理由）。
// なので 2026-12-02 に、相場の枠の駿河屋は Yahoo!ショッピング（もしもアフィリエイト。くじページ・計算ページと同じリンク）に、
// 売る枠は、くじページと同じフィギュア買取ネット（A8）の宅配買取に入れ替えた。
const GENERIC_KEYWORD = '一番くじ'

const COMPARE_LINKS = [
  {
    href: `https://px.a8.net/svt/ejp?a8mat=4B3MEQ+DIF6SA+5LNQ+5YJRM&a8ejpredirect=${encodeURIComponent(`https://jp.mercari.com/search?keyword=${encodeURIComponent(GENERIC_KEYWORD)}`)}`,
    label: 'メルカリ',
    event: 'メルカリで相場を見る【PR】_blog',
  },
  {
    href: `https://af.moshimo.com/af/c/click?a_id=5570999&p_id=1225&pc_id=1925&pl_id=18502&url=${encodeURIComponent(`https://shopping.yahoo.co.jp/search?p=${encodeURIComponent(GENERIC_KEYWORD)}`)}`,
    label: 'Yahoo!ショッピング',
    event: 'Yahoo!ショッピングで見る【PR】_blog',
  },
]

export function CompareCTA() {
  return (
    <section className="px-4 pt-8">
      <div className="bg-white border-[1.5px] border-line rounded-lg px-3 pt-2.5 pb-3">
        <p className="mb-2 text-xs font-bold text-ink-2">相場を調べる【PR】</p>
        <div className="grid grid-cols-2 gap-1.5">
          {COMPARE_LINKS.map(l => (
            <AffiliateAnchor key={l.label} href={l.href} eventLabel={l.event} className="flex items-center justify-center h-11 rounded-md bg-ground text-[13px] font-bold text-sumi hover:text-shu-ink">
              {l.label}
            </AffiliateAnchor>
          ))}
        </div>
      </div>
    </section>
  )
}

export function SellCTA() {
  return (
    <section className="px-4 pt-8">
      <div className="bg-white border-[1.5px] border-line rounded-lg px-3 pt-2.5 pb-3">
        <p className="mb-2 text-xs font-bold text-ink-2">まとめて売る</p>
        <BuybackLink tone="plain" eventLabel="買取_フィギュア買取ネット_blog" />
      </div>
    </section>
  )
}
