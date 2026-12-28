// 相場の検索（ヤフオクの落札・Yahoo!ショッピングの出品）で使う、検索語と出品の選び方。
// 計算ページの取り直し（app/api/market-price）と毎日の自動更新（app/api/cron/update-prices）で共通。
// 出品の選び方は scripts/fetch_prize_prices.py にも同じものを書いている（直すときは両方）。
// Happyくじ（2026-12-27）は下の buildHappyKeywords・isSingleHappyListing。毎日の自動更新（update-prices の⑦）だけで使う。
import { happyItemName, happyListedGrade, happyTitleCore } from './searchKeyword'

// アクセント記号だけを外して NFC で組み直す（組み直さないと「グ」が「ク＋濁点」に分かれたまま検索に入る。2026-11-28）
export function normalizeAccents(str: string): string {
  return str.normalize('NFD').replace(/[̀-ͯ]/g, '').normalize('NFC')
}

export function extractItemName(prizeName: string): string {
  return prizeName.replace(/^[A-ZＡ-Ｚa-z\w]*賞\s*/, '').trim() || prizeName
}

// 検索語は、くじの名前の全部 → くじの名前の最初の語、の順に試す。
// くじの名前を外した検索語（「一番くじ E賞 フィギュア」など）は、別のくじの品を拾うので使わない（2026-11-28）。
export function buildKeywords(prizeName: string, kujiTitle: string, grade: string): string[] {
  const itemName = extractItemName(prizeName)
  const titleCore = kujiTitle.replace(/^一番くじ\s*/, '').trim()
  const titleFull = normalizeAccents(titleCore)
  const titlePrefix = normalizeAccents(titleCore.split(/\s+/)[0] ?? '')
  const tier0 = grade ? `一番くじ ${titleFull} ${grade} ${itemName}` : `一番くじ ${titleFull} ${itemName}`
  const tier1 = grade ? `一番くじ ${titlePrefix} ${grade} ${itemName}` : `一番くじ ${titlePrefix} ${itemName}`
  return [...new Set([tier0, tier1])]
}

export function isRelevant(keyword: string, title: string, threshold = 0.35): boolean {
  const kwWords = new Set(keyword.toLowerCase().split(/[\s　・「」【】（）()]+/).filter(Boolean))
  if (kwWords.size === 0) return true
  const titleLower = title.toLowerCase()
  const matched = [...kwWords].filter(w => titleLower.includes(w)).length
  return matched / kwWords.size >= threshold
}

function normalizeForMatch(s: string): string {
  return s.normalize('NFKC').toLowerCase().replace(/\s+/g, '')
}

// 「A賞」「ラストワン賞」などの賞の記号（全角や空白は normalizeForMatch でそろえてから見る）
const GRADE_PATTERN = /(?<![a-z])[a-z]賞|ラストワン賞|ダブルチャンス賞/g
// まとめ売りに使われる言葉
const BUNDLE_PATTERNS = [
  /セット/, /まとめ/, /他多数/, /大量/, /一括/, /コンプ/, /全\d*種/, /各種/,
  /(?:[2-9]|\d{2,})(?:種|点|個|体)/, /\+/, /×\d/,
]

// 賞の名前の2文字ずつの並びのうち、出品のタイトルに入っている割合（書き方が少し違っても合うように）
function itemCoverage(item: string, title: string): number {
  if (item.length < 2) return item && title.includes(item) ? 1 : 0
  let hit = 0
  for (let i = 0; i < item.length - 1; i++) if (title.includes(item.slice(i, i + 2))) hit++
  return hit / (item.length - 1)
}
// 出品に、賞の名前の半分以上か、賞の記号（A賞など）と賞の名前の4分の1以上が入っていること（2026-12-28）
const ITEM_MIN_COVERAGE = 0.5
const ITEM_MIN_COVERAGE_WITH_GRADE = 0.25

// 記号を外す（「アル（ドレス） フィギュア 1/7」と「アル ドレス フィギュア」を同じように見る）
function stripSymbols(s: string): string {
  return normalizeForMatch(s).replace(/[()［］[\]「」『』【】〈〉・/&!?~〜:,.'"#＊*_\-‐―]/g, '')
}
// フィギュアやぬいぐるみの型の名前。出品では「童磨 MASTERLISE」を「童磨 フィギュア」と書く人が多い（2026-12-28）
const FIGURE_LINE_RE = /masterlise|expiece|gracemaster|masterelive|revible|sofvics?|displayful|dioramiquemaster|monsterlise|gigant|megaimpact|bustisan|acllect|potepotte|plus|extra/g
// 賞の名前のままと、型の名前を外した名前の、入っている割合の高い方
function prizeCoverage(itemName: string, listingTitle: string): number {
  const item = stripSymbols(itemName)
  const title = stripSymbols(listingTitle)
  const core = item.replace(FIGURE_LINE_RE, '')
  return Math.max(itemCoverage(item, title), core.length >= 2 && core !== item ? itemCoverage(core, title) : 0)
}

// 目当ての賞を 1 つだけ売っている出品かどうか。
// 11/28 に検索を再現して、まとめ売り（「A賞 マルチクロス B賞 金色の闇 フィギュア」「… 他多数」「… 3種」）が
// 中央値を押し上げ、フィギュアの賞の販売価格に同じキャラの安いグッズが入っていたのを確かめた（MEASUREMENT_PLAN.md）。
// 出品のタイトルにある賞の記号。空白を消す前に探す（消してからだと「ANNIVERSARY E賞」が「anniversarye賞」になり、E賞と読めない。2026-12-28）
function listedGrades(listingTitle: string): string[] {
  return [...listingTitle.normalize('NFKC').toLowerCase().matchAll(GRADE_PATTERN)].map(m => m[0])
}

// くじの番号（「Part7」「vol.2」「第2弾」）。同じ作品の別の弾の出品を外すのに使う
const KUJI_NUMBER_RE = /(?<![a-z])(?:part|vol)\.?\s*(\d+)|第?\s*(\d+)\s*弾/g
function kujiNumbers(s: string): string[] {
  return [...s.normalize('NFKC').toLowerCase().matchAll(KUJI_NUMBER_RE)].map(m => String(Number(m[1] ?? m[2])))
}

export type SiblingPrize = { grade: string; itemName: string }
// siblings：同じくじの賞（等級と賞の名前。目当ての賞が入っていてもよい）。渡すと、ほかの賞の方がよく合う出品を外す
// kujiTitle：くじの名前。渡すと、くじの番号（Part7 など）とちがう番号の出品を外す
export type ListingContext = { siblings?: SiblingPrize[]; kujiTitle?: string }

export function isSingleItemListing(listingTitle: string, grade: string, itemName: string, ctx: ListingContext = {}): boolean {
  const { siblings = [], kujiTitle = '' } = ctx
  const title = normalizeForMatch(listingTitle)
  const target = normalizeForMatch(grade)
  const item = normalizeForMatch(itemName)

  // ほかの賞の記号が入っている出品は、まとめ売りか別の賞
  const grades = listedGrades(listingTitle)
  if (grades.some(g => g !== target)) return false
  // くじの番号がちがう出品は、同じ作品の別の弾（Part7 のくじに Part4 の同じ名前の賞、vol.2 に vol.1。2026-12-28）
  const ownNumbers = kujiNumbers(kujiTitle)
  if (ownNumbers.length > 0) {
    const listed = kujiNumbers(listingTitle)
    if (listed.length > 0 && !listed.some(n => ownNumbers.includes(n))) return false
  }
  // ラストワン賞は上の賞の色違いのことが多いので、「ラストワン」の有無で分ける
  const targetIsLast = target.includes('ラストワン')
  if (targetIsLast !== title.includes('ラストワン')) return false
  // どの賞の出品かがわかるものだけ（2026-12-28）。ヤフオクは合う出品が少ないと似た出品を混ぜて返すので、
  // 「一番くじ」と「ラストワン賞」だけが合う別のくじの出品（ホイッピ＆ラッピのラストワン賞に、ちいかわ・クレヨンしんちゃんのラストワン賞）や、
  // くじの名前だけの出品が入っていた
  const hasGrade = target !== '' && grades.includes(target)
  const coverage = prizeCoverage(itemName, listingTitle)
  if (coverage < ITEM_MIN_COVERAGE && !(hasGrade && coverage >= ITEM_MIN_COVERAGE_WITH_GRADE)) return false
  // 等級の書いていない出品は、同じくじのほかの賞の方がよく合うなら外す（2026-12-28）。
  // 「A賞 五条悟 フィギュア」に「夏油傑 フィギュア」、「シンオウ地方 旅立ちの3匹」に「ホウエン地方 旅立ちの3匹」が入っていた。
  // ラストワン賞は上の賞と名前が似ているので、ラストワン賞どうし・それ以外どうしでくらべる
  if (!hasGrade && siblings.some(s => normalizeForMatch(s.grade).includes('ラストワン') === targetIsLast
    && prizeCoverage(s.itemName, listingTitle) > coverage)) return false
  // フィギュアの賞に、フィギュアでない出品（同じキャラのグッズなど）を混ぜない
  if (item.includes('フィギュア') && !title.includes('フィギュア') && !title.includes('figure')) return false
  // まとめ売りの言葉。賞の名前そのものに入っている言葉（例：「缶バッジ＆フォトカードセット」）は見ない
  return BUNDLE_PATTERNS.every(re => re.test(item) || !re.test(title))
}

// ── Happyくじ（2026-12-27） ──────────────────────────────────────────────

// 検索語は「Happyくじ 作品名 A賞 賞の名前」→ 作品名の最初の語、の順（一番くじの buildKeywords と同じ形）。
// 賞の名前を外すと、同じ作品の別の Happyくじ（「ズートピア 10thアニバーサリー」など）の品を拾うので外さない（12/27 に確かめた）。
export function buildHappyKeywords(prizeName: string, kujiTitle: string, grade: string): string[] {
  const core = happyTitleCore(kujiTitle)
  const prefix = core.split(' ')[0] ?? ''
  const kw = (title: string) => ['Happyくじ', title, happyListedGrade(grade), happyItemName(prizeName)].filter(Boolean).join(' ')
  return [...new Set([kw(core), kw(prefix)])]
}

// Happyくじのいちばん最後の賞は「Last賞」（ベアブリックは「L@ST賞」）。出品では「ラストワン」と書く人もいる。
// 「ラスト」だけで見ると「イラスト」に当たるので、賞の形で見る。
const HAPPY_LAST_RE = /last賞|l@st賞|ラスト賞|ラストワン/

// 賞の名前の書き方の違い（「付き」と「付」、「SET」と「セット」）をそろえる
function normalizeHappyItem(s: string): string {
  return normalizeForMatch(s).replace(/set/g, 'セット').replace(/付き/g, '付')
}

const HAPPY_ITEM_MIN_COVERAGE = ITEM_MIN_COVERAGE
const HAPPY_ITEM_MIN_COVERAGE_WITH_GRADE = ITEM_MIN_COVERAGE_WITH_GRADE // 賞の記号が合っているときでも、賞の名前が少しは入っていること
// 出品のタイトルの「Happyくじ」（空白は normalizeForMatch で消える。「ハッピーくじ」と書く人もいる）
const HAPPY_BRAND_RE = /happyくじ|ハッピーくじ/

// くじの名前の言葉で、どのくじの出品かを確かめる（2026-12-28）。
// 「ポスター」「Tシャツ」のような賞は、どの Happyくじにもあるので、EWOKS の H賞 ポスターに
// アベンジャーズの H賞 ポスターが入っていた。くじの名前に固有の言葉（EWOKS、ハロウィンなど）が出品に入っていることを見る。
const HAPPY_STOP_WORDS = new Set(['and', 'the', 'characters', 'collection', 'vol', 'happy', 'くじ', 'アンド'])
// 作品やメーカーの言葉。同じ作品の別のくじと区別できないので、くじの名前にほかの言葉が無いときだけ使う
const HAPPY_BRAND_WORDS = new Set(['disney', 'ディズニー', 'sanrio', 'サンリオ', 'marvel', 'マーベル', 'pixar', 'ピクサー', 'star', 'wars'])
// 出品では英語とカタカナのどちらで書かれることもある言葉
const HAPPY_WORD_ALIASES: Record<string, string[]> = {
  disney: ['ディズニー'], sanrio: ['サンリオ'], marvel: ['マーベル'], pixar: ['ピクサー'], stitch: ['スティッチ'],
  halloween: ['ハロウィン'], ハロウィン: ['halloween'], ewoks: ['イウォーク'], zootopia: ['ズートピア'], ズートピア: ['zootopia'],
  'spider-man': ['スパイダーマン', 'spiderman'], スパイダーマン: ['spider-man', 'spiderman'], 'spider-verse': ['スパイダーバース'],
  tom: ['トム'], jerry: ['ジェリー'], holiday: ['ホリデー'], christmas: ['クリスマス'], クリスマス: ['christmas'],
}

/** くじの名前（と作品）から、出品の確かめに使う言葉を作る。作品の言葉（Disney など）は、ほかに言葉が無いときだけ使う */
export function happyKujiWords(kujiTitle: string, series: string | null): string[] {
  const seriesWords = new Set((series ?? '').normalize('NFKC').toLowerCase().split(/\s+/).filter(Boolean))
  const words = happyTitleCore(kujiTitle)
    .normalize('NFKC').toLowerCase().split(/\s+/)
    .map(w => w.replace(/くじ\d*$/, '').replace(/\d+$/, '')) // 「オーナメントくじ2026」「halloween2026」
    .filter(w => w.length >= 3 && !/^\d+$/.test(w) && !HAPPY_STOP_WORDS.has(w)) // 「on」「デイ」のような短い言葉はほかの出品にも入る
  const own = words.filter(w => !seriesWords.has(w) && !HAPPY_BRAND_WORDS.has(w))
  return [...new Set(own.length > 0 ? own : words)]
}

function hasKujiWord(title: string, words: string[]): boolean {
  return words.some(w => itemCoverage(w, title) >= HAPPY_ITEM_MIN_COVERAGE || (HAPPY_WORD_ALIASES[w] ?? []).some(a => title.includes(a)))
}

// 目当ての賞を 1 つだけ売っている出品かどうか（isSingleItemListing の Happyくじ版）
// kujiWords：happyKujiWords で作った、くじの名前の言葉。空なら確かめない
export function isSingleHappyListing(listingTitle: string, grade: string, itemName: string, kujiWords: string[] = []): boolean {
  const title = normalizeHappyItem(listingTitle)
  const target = normalizeForMatch(grade)
  const item = normalizeHappyItem(itemName)
  const targetIsLast = HAPPY_LAST_RE.test(target)

  // Happyくじの出品だけ。同じキャラの別のくじ（「サンリオ当りくじ ポムポムプリン①ぬいぐるみA」、一番くじ）を拾わない（2026-12-28）
  if (!HAPPY_BRAND_RE.test(title)) return false
  // 同じ Happyくじの出品だけ（別の Happyくじの同じ名前の賞を拾わない）
  if (kujiWords.length > 0 && !hasKujiWord(title, kujiWords)) return false
  // Last賞かどうかが合わない出品（A賞を探しているのに Last賞が入っている、など）は外す
  if (targetIsLast !== HAPPY_LAST_RE.test(title)) return false
  // ほかの賞の記号が入っている出品は、まとめ売りか別の賞
  for (const g of listedGrades(listingTitle)) {
    if (targetIsLast && g === 'ラストワン賞') continue
    if (g !== target) return false
  }
  // どの賞の出品かがわかるものだけ。賞の名前の大部分か、賞の記号（A賞・Last賞など）と賞の名前の一部が入っていること（2026-12-28）。
  // くじの名前だけの出品（「Happyくじ『Sanrio characters PUNKS Party』」3,000円）が、ステッカーの賞の相場に入っていた。
  // 賞の記号だけで賞の名前が無い出品は、別の Happyくじの同じ記号の賞のことがある（ディズニーとサンリオのハロウィンの「A賞」）
  const hasGrade = targetIsLast || (happyListedGrade(grade) !== '' && title.includes(target))
  const coverage = itemCoverage(item, title)
  if (coverage < HAPPY_ITEM_MIN_COVERAGE && !(hasGrade && coverage >= HAPPY_ITEM_MIN_COVERAGE_WITH_GRADE)) return false
  // フィギュアの賞に、フィギュアでない出品を混ぜない
  if (item.includes('フィギュア') && !title.includes('フィギュア') && !title.includes('figure')) return false
  // まとめ売りの言葉。賞の名前そのものに入っている言葉は見ない（「ステッカーSET」の賞なら「セット」は見ない）
  return BUNDLE_PATTERNS.every(re => re.test(item) || !re.test(title))
}
