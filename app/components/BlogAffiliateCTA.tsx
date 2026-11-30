import AffiliateAnchor from './AffiliateAnchor'

// コラムの本文のあとに置く、相場を調べる・売るための外のリンク（2026-12 の作り直しの見た目）。
// 本文で「相場と比べる」「駿河屋の買取」と書いている記事だけに出す（app/blog/[slug]/page.tsx の COMPARE_CTA_SLUGS・SELL_CTA_SLUGS）。
// 特定の商品に紐づかないので、一般のキーワードで開く。link_label は前と同じ（〜_blog）。
const GENERIC_KEYWORD = '一番くじ'

const COMPARE_LINKS = [
  {
    href: `https://px.a8.net/svt/ejp?a8mat=4B3MEQ+DIF6SA+5LNQ+5YJRM&a8ejpredirect=${encodeURIComponent(`https://jp.mercari.com/search?keyword=${encodeURIComponent(GENERIC_KEYWORD)}`)}`,
    label: 'メルカリ',
    event: 'メルカリで相場を見る【PR】_blog',
  },
  {
    href: `https://affiliate.suruga-ya.jp/modules/af/af_jump.php?user_id=5303&goods_url=https%3A%2F%2Fwww.suruga-ya.jp%2Fsearch%3Fsearch_word%3D${encodeURIComponent(GENERIC_KEYWORD)}`,
    label: '駿河屋',
    event: '駿河屋で相場を見る【PR】_blog',
  },
]

const SURUGA_KAITORI_URL = `https://affiliate.suruga-ya.jp/modules/af/af_jump.php?user_id=5303&goods_url=${encodeURIComponent('https://www.suruga-ya.jp/man/kaitori/kaitoritop.html')}`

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
        <p className="mb-2 text-xs font-bold text-ink-2">売る【PR】</p>
        <AffiliateAnchor href={SURUGA_KAITORI_URL} eventLabel="駿河屋に売る_blog" className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-md bg-ground text-sumi hover:text-shu-ink">
          <span>
            <span className="block text-[13px] font-bold">駿河屋に売る</span>
            <span className="block text-[11px] text-ink-2">宅配・出張買取に対応、査定は無料</span>
          </span>
          <span aria-hidden="true" className="text-shu-ink">↗</span>
        </AffiliateAnchor>
      </div>
    </section>
  )
}
