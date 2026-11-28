// アフィリエイトのリンク先。メルカリは A8（メルカリアンバサダー）の経由リンクで、検索結果のページへ飛ばす。
const MERCARI_A8 = 'https://px.a8.net/svt/ejp?a8mat=4B3MEQ+DIF6SA+5LNQ+5YJRM&a8ejpredirect='

export function mercariSearchUrl(keyword: string): string {
  return `${MERCARI_A8}${encodeURIComponent(`https://jp.mercari.com/search?keyword=${encodeURIComponent(keyword)}`)}`
}

// メルカリの売り切れの出品だけの検索（売る人が値付けの目安にする）。A8 の経由リンクは上と同じ。
export function mercariSoldUrl(keyword: string): string {
  return `${MERCARI_A8}${encodeURIComponent(`https://jp.mercari.com/search?keyword=${encodeURIComponent(keyword)}&status=sold_out`)}`
}

// 駿河屋の買取検索（駿河屋のアフィリエイト経由）。くじページの「駿河屋で相場を見る」と同じ書き方にしている
// （goods_url の中のキーワードだけをエンコードする形で、検索のページへ転送されるのを確かめてある）。
export function surugayaKaitoriSearchUrl(keyword: string): string {
  return `https://affiliate.suruga-ya.jp/modules/af/af_jump.php?user_id=5303&goods_url=https%3A%2F%2Fwww.suruga-ya.jp%2Fkaitori%2Fsearch_buy%3Fsearch_word%3D${encodeURIComponent(keyword)}`
}
