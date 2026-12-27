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

// 目当ての賞を 1 つだけ売っている出品かどうか。
// 11/28 に検索を再現して、まとめ売り（「A賞 マルチクロス B賞 金色の闇 フィギュア」「… 他多数」「… 3種」）が
// 中央値を押し上げ、フィギュアの賞の販売価格に同じキャラの安いグッズが入っていたのを確かめた（MEASUREMENT_PLAN.md）。
export function isSingleItemListing(listingTitle: string, grade: string, itemName: string): boolean {
  const title = normalizeForMatch(listingTitle)
  const target = normalizeForMatch(grade)
  const item = normalizeForMatch(itemName)

  // ほかの賞の記号が入っている出品は、まとめ売りか別の賞
  for (const m of title.matchAll(GRADE_PATTERN)) {
    if (m[0] !== target) return false
  }
  // ラストワン賞は上の賞の色違いのことが多いので、「ラストワン」の有無で分ける
  if (target.includes('ラストワン') !== title.includes('ラストワン')) return false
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

// 目当ての賞を 1 つだけ売っている出品かどうか（isSingleItemListing の Happyくじ版）
export function isSingleHappyListing(listingTitle: string, grade: string, itemName: string): boolean {
  const title = normalizeForMatch(listingTitle)
  const target = normalizeForMatch(grade)
  const item = normalizeForMatch(itemName)
  const targetIsLast = HAPPY_LAST_RE.test(target)

  // Last賞かどうかが合わない出品（A賞を探しているのに Last賞が入っている、など）は外す
  if (targetIsLast !== HAPPY_LAST_RE.test(title)) return false
  // ほかの賞の記号が入っている出品は、まとめ売りか別の賞
  for (const m of title.matchAll(GRADE_PATTERN)) {
    if (targetIsLast && m[0] === 'ラストワン賞') continue
    if (m[0] !== target) return false
  }
  // フィギュアの賞に、フィギュアでない出品を混ぜない
  if (item.includes('フィギュア') && !title.includes('フィギュア') && !title.includes('figure')) return false
  // まとめ売りの言葉。賞の名前そのものに入っている言葉は見ない
  return BUNDLE_PATTERNS.every(re => re.test(item) || !re.test(title))
}
