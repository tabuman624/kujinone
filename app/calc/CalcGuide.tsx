import Link from 'next/link'
import { expectedDraws } from '../lib/ev'

// 計算ページの説明（使い方・計算のしくみ・数字の見方）。サーバーで HTML に描く。
// 旧 /howto の3ステップもここに移した（/howto は /calc へ転送）。
// 例の数字は固定。くじのデータは使わないので、ページは静的なまま（ISR の再生成は増えない）。
// 2026-12 の作り直し：押すと開く形（details）にした。閉じていても HTML には入っている。
// 文は、スマホで1文が1行に収まる長さにして、文ごとに改行する。

const PRICE = 800

const yen = (n: number) => Math.round(n).toLocaleString('ja-JP')
// 計算結果の表示（CalcClient の formatTimes）と同じ形：整数ならそのまま、端数は小数第1位まで
const fmtTimes = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

const STEPS = [
  {
    title: 'くじを選ぶ',
    lines: ['くじのページの「狙いの賞で計算する」から。', '値段と賞の一覧が入った状態で始まります。'],
  },
  {
    title: '目当ての賞と、残りの本数を入れる',
    lines: ['目当ての賞を押して選びます。', '店頭の半券表で、残りの本数を確かめます。', 'わからなければ、初めの数のままで大丈夫。'],
  },
  {
    title: '相場と見比べる',
    lines: ['結果の金額は、出るまでの平均の費用です。', '発売済みなら、同じ画面に相場も出ます。'],
  },
]

const EXAMPLES = [
  { label: '80本の中に、A賞が1本', total: 80, target: 1 },
  { label: '残り40本で、A賞がまだ1本', total: 40, target: 1 },
  { label: '80本の中に、A賞とB賞が1本ずつ', total: 80, target: 2 },
]

const RELATED = [
  { href: '/method', label: '期待値の計算方法（式と前提）' },
  { href: '/blog/kitaichi-toha', label: '一番くじの期待値とは？計算方法をわかりやすく解説' },
  { href: '/blog/ichiban-kuji-probability', label: '一番くじの確率の計算方法｜A賞〜D賞・ラストワン賞の当たる確率' },
]

function Fold({ id, title, children }: { id?: string; title: string; children: React.ReactNode }) {
  return (
    <details id={id} className="group border-t border-rule first:border-t-0 scroll-mt-4">
      <summary className="flex items-center justify-between min-h-[52px] px-3.5 cursor-pointer list-none text-[13.5px] font-bold [&::-webkit-details-marker]:hidden">
        {title}
        <span aria-hidden="true" className="kj-anim text-lg text-ink-2 transition-transform duration-200 group-open:rotate-45">＋</span>
      </summary>
      <div className="kj-anim px-3.5 pb-4 text-[13px] leading-relaxed text-ink-3" style={{ animation: 'kjFade 240ms ease-out' }}>
        {children}
      </div>
    </details>
  )
}

export default function CalcGuide() {
  return (
    <section aria-label="計算について" className="px-4 pt-8 pb-10">
      <div className="bg-white border-[1.5px] border-line rounded-lg">
        <Fold id="howto" title="使い方">
          <ol className="space-y-3">
            {STEPS.map((s, i) => (
              <li key={s.title} className="flex items-start gap-2.5">
                <span className="w-6 h-6 flex-shrink-0 rounded-full bg-tag text-shu-ink font-maru font-black text-xs flex items-center justify-center tabular-nums">{i + 1}</span>
                <div className="min-w-0">
                  <h3 className="text-[13px] font-bold text-sumi">{s.title}</h3>
                  {s.lines.map(line => <p key={line} className="text-xs text-ink-3">{line}</p>)}
                </div>
              </li>
            ))}
          </ol>
        </Fold>

        <Fold title="計算のしくみ">
          <p>平均の回数は、次の式で求めます。</p>
          <p className="my-2 py-2 rounded-md bg-ground text-center font-maru font-black text-shu-ink text-[13px]">（残りの総本数＋1）÷（目当ての賞の残り＋1）</p>
          <p>金額は、この回数に1回の値段をかけたものです。</p>
          <p>1回{PRICE}円のときの例です。</p>
          <div className="mt-2 rounded-md border border-line overflow-hidden">
            <table className="w-full text-xs tabular-nums">
              <thead className="bg-ground text-ink-2">
                <tr>
                  <th scope="col" className="text-left font-bold px-2.5 py-1.5">箱の状態</th>
                  <th scope="col" className="text-right font-bold px-2.5 py-1.5 whitespace-nowrap">平均</th>
                  <th scope="col" className="text-right font-bold px-2.5 py-1.5 whitespace-nowrap">金額</th>
                </tr>
              </thead>
              <tbody>
                {EXAMPLES.map(ex => {
                  const t = expectedDraws(ex.total, ex.target)
                  return (
                    <tr key={ex.label} className="border-t border-rule">
                      <td className="px-2.5 py-2">{ex.label}</td>
                      <td className="px-2.5 py-2 text-right font-bold text-sumi whitespace-nowrap">{fmtTimes(t)}回</td>
                      <td className="px-2.5 py-2 text-right whitespace-nowrap">約{yen(t * PRICE)}円</td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
          <p className="mt-2">「80本に1本だから80回」とはなりません。</p>
          <p>引いたくじは、箱に戻らないからです。</p>
          <p>1本しかない賞なら、平均で半分ほどの回数で出ます。</p>
          <Link href="/method" className="inline-flex items-center min-h-11 text-shu-ink hover:underline">期待値の計算方法（くわしい説明）</Link>
        </Fold>

        <Fold title="数字の見方">
          <ul className="space-y-2.5">
            <li>
              <p>平均の回数は、目安です。</p>
              <p>80本に1本の賞は、40回までに出る確率がちょうど半分です。</p>
            </li>
            <li>
              <p>総本数は公表されていないので、80本と仮定しています。</p>
              <p>店頭で残りの本数がわかれば、書き換えてください。</p>
            </li>
            <li>
              <p>複数の賞を選ぶと、「どれか1つが出るまで」の回数です。</p>
              <p>全部そろうまでの回数ではありません。</p>
            </li>
            <li>
              <p>ラストワン賞は抽選ではないので、計算に入りません。</p>
              <p>確実に取る費用は「残りの本数×1回の値段」です。</p>
              <Link href="/blog/ichiban-kuji-last-one" className="inline-flex items-center min-h-11 text-shu-ink hover:underline">ラストワン賞の狙い方</Link>
            </li>
            <li>
              <p>一番くじONLINEの手順・回数の上限・送料は、こちらです。</p>
              <Link href="/blog/ichiban-kuji-online" className="inline-flex items-center min-h-11 text-shu-ink hover:underline">一番くじオンラインのラストワン賞の狙い方と売り切れ対策</Link>
            </li>
          </ul>
        </Fold>
      </div>

      <h2 className="font-maru font-black text-lg mt-7 mb-2.5">あわせて読む</h2>
      <div className="bg-white border-[1.5px] border-line rounded-lg">
        {RELATED.map((r, i) => (
          <Link key={r.href} href={r.href} className={`flex items-center justify-between gap-2 min-h-[52px] px-3.5 py-2 text-[13px] leading-snug text-sumi hover:text-shu-ink ${i > 0 ? 'border-t border-rule' : ''}`}>
            {r.label}<span aria-hidden="true" className="text-shu-ink">→</span>
          </Link>
        ))}
      </div>
    </section>
  )
}
