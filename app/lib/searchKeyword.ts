// メルカリ・駿河屋・Yahoo!ショッピング・楽天など二次流通サイトへの検索リンク用の
// キーワードを組み立てる。以前は「タイトル先頭2語」「タイトル全文そのまま」など
// 場当たり的な実装がページごとに散らばっており、括弧が閉じないまま切れる
// （例:「一番くじ 映画『ウィキッド」）等でリンク先が0件ヒットになるケースが
// 163くじ中42件（25.8%）あった。ここで一箇所にまとめ、記号除去後に単語単位で
// 組み立てることで、途中で記号が千切れる事故を防ぐ。

const SYMBOLS_RE = /[『』「」【】〈〉《》\[\]()（）~～!！?？:：・,、。.．]/g

// 「Pokémon」→「Pokemon」のようにアクセント記号だけを外す。最後に NFC で組み直す。
// 組み直さないと「グ」「バ」が「ク＋濁点」に分かれたまま検索のリンクに入る（2026-11-28 に見つけた。メルカリ・駿河屋・Yahoo! のリンクがそうなっていた）。
function normalizeAccents(str: string): string {
  return str.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC')
}

function cleanText(str: string): string {
  return normalizeAccents(str)
    .replace(SYMBOLS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

function stripTitlePrefix(kujiTitle: string): string {
  return kujiTitle.replace(/^一番くじ\s*/, '').trim()
}

export function extractItemName(prizeName: string): string {
  return prizeName.replace(/^[A-ZＡ-Ｚa-z\w]*賞\s*/, '').trim() || prizeName
}

/** ページ全体（くじ本体）向けの検索キーワード。作品名の先頭数語まで使う。 */
export function buildTitleKeyword(kujiTitle: string, maxWords = 4): string {
  const words = cleanText(stripTitlePrefix(kujiTitle)).split(' ').filter(Boolean).slice(0, maxWords)
  return ['一番くじ', ...words].join(' ').trim()
}

/** 賞品単位の検索キーワード（作品名の先頭1語 + 賞 + 景品名）。 */
export function buildPrizeKeyword(kujiTitle: string, grade: string, prizeName: string): string {
  const titleWord = cleanText(stripTitlePrefix(kujiTitle)).split(' ').filter(Boolean)[0] ?? ''
  const itemName = cleanText(extractItemName(prizeName))
  return ['一番くじ', titleWord, grade, itemName].filter(Boolean).join(' ')
}

// 「A賞」「SP賞」「ラストワン賞」のように、出品のタイトルにもそのまま書かれやすい賞の名前。
// hololive の「響咲リオナ賞」のようなキャラクター名の賞は出品のタイトルに書かれにくく、入れると検索に引っかからなくなる。
const LISTED_GRADE_RE = /^([A-ZＡ-Ｚ]|SP|ラストワン)賞$/

/** メルカリで賞を探すときのキーワード（作品名の先頭1語 + 賞の名前（A賞などのとき） + 景品名）。 */
export function buildMercariPrizeKeyword(kujiTitle: string, grade: string, prizeName: string): string {
  const titleWord = cleanText(stripTitlePrefix(kujiTitle)).split(' ').filter(Boolean)[0] ?? ''
  const itemName = cleanText(extractItemName(prizeName))
  return ['一番くじ', titleWord, LISTED_GRADE_RE.test(grade) ? grade : '', itemName].filter(Boolean).join(' ')
}

/** 駿河屋の買取検索で賞を探すときのキーワード（作品名の先頭2語 + 賞の名前。A賞などでない賞は景品名）。 */
// 駿河屋の買取の商品名は「六平千鉱 「一番くじ カグラバチ」 MASTERLISE B賞 フィギュア」のように、くじの名前と賞がそのまま入る。
// 景品名まで入れると、表記の違いで目当ての賞が出ないことがあった（2026-11-28、カグラバチ B賞）。賞の名前だけなら一番上に出た。
export function buildSurugayaKaitoriKeyword(kujiTitle: string, grade: string, prizeName: string): string {
  const titleWords = cleanText(stripTitlePrefix(kujiTitle)).split(' ').filter(Boolean).slice(0, 2)
  const tail = LISTED_GRADE_RE.test(grade) ? grade : cleanText(extractItemName(prizeName))
  return ['一番くじ', ...titleWords, tail].filter(Boolean).join(' ')
}
