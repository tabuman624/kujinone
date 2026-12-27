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

// ── Happyくじ（2026-12-27） ──────────────────────────────────────────────
// 公式の名前は「Happyくじ「ナルミヤキャラクターズ」＜スイーツコレクション＞」「Happyくじ / MARVEL『アベンジャーズ / ドゥームズデイ』」の形。
// 出品のタイトルは「Happyくじ ズートピア A賞 ジュニア・レンジャー フィギュア」のように、かっこの中の名前で書かれることが多い
// （12/27 にヤフオクの落札で確かめた。「ハッピーくじ」と書いても同じ結果になる）。なので、かっこの中を作品名として使う。
const HAPPY_SYMBOLS_RE = /[『』「」【】〈〉《》＜＞<>\[\]［］()（）~～〜!！?？:：・,、。.．/／™®“”‘’"']/g

function cleanHappyText(str: string): string {
  return normalizeAccents(str)
    .replace(/［[^］]*］|\[[^\]]*\]/g, ' ') // 賞の名前に入っている「［全1種］」のような注
    .replace(HAPPY_SYMBOLS_RE, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/** Happyくじの作品名（最初の『』「」の中。無ければ「Happyくじ」を外した名前）。 */
export function happyTitleCore(kujiTitle: string): string {
  const t = kujiTitle.replace(/Happyくじ/gi, ' ')
  const m = t.match(/[『「]([^』」]+)[』」]/)
  return cleanHappyText(m ? m[1] : t)
}

/** Happyくじの賞の名前から、記号と「［全1種］」を外したもの。 */
export function happyItemName(prizeName: string): string {
  return cleanHappyText(extractItemName(prizeName))
}

// 出品のタイトルにも書かれやすい賞の名前（A賞・SP賞・Last賞）。「アクリルオーナメント賞」などは入れない（一番くじの LISTED_GRADE_RE と同じ考え）
const HAPPY_LISTED_GRADE_RE = /^([A-ZＡ-Ｚ]|SP|LAST|L@ST)賞$/i
export function happyListedGrade(grade: string): string {
  return HAPPY_LISTED_GRADE_RE.test(grade) ? grade : ''
}

/** Happyくじのくじ全体を探すときのキーワード（buildTitleKeyword の Happyくじ版）。 */
export function buildHappyTitleKeyword(kujiTitle: string, maxWords = 4): string {
  return ['Happyくじ', ...happyTitleCore(kujiTitle).split(' ').filter(Boolean).slice(0, maxWords)].join(' ')
}

/** メルカリで Happyくじの賞を探すときのキーワード（buildMercariPrizeKeyword の Happyくじ版）。 */
export function buildHappyMercariPrizeKeyword(kujiTitle: string, grade: string, prizeName: string): string {
  const titleWord = happyTitleCore(kujiTitle).split(' ')[0] ?? ''
  return ['Happyくじ', titleWord, happyListedGrade(grade), happyItemName(prizeName)].filter(Boolean).join(' ')
}
