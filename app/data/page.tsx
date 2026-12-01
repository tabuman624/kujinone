import type { Metadata } from 'next'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import { todayJst, jaMonthDay } from '../lib/jst'
import { computeKujiStats, pyRound, type Bar, type StatKuji, type StatPrize, type StatPricePoint } from '../lib/kujiStats'
import { expectedDraws } from '../lib/ev'
import { OG_BASE, X_HANDLE, X_URL } from '../lib/siteMeta'

// くじのねが集めたデータの集計（X の水曜の豆知識と同じ計算。app/lib/kujiStats.ts）。
// 再生成は1日1回。日付の切り替わり後の更新は /api/cron/revalidate-changed（毎日0時台）が行う。
export const revalidate = 86400

const title = 'データで見る一番くじ｜発売曜日・販売店・相場の集計'
const description =
  '一番くじの発売日・販売店・中古相場を集計。発売が多い曜日、コンビニ別の取り扱い、ラストワン賞とA賞の相場の比較、発売から1週間の相場の変化などを、毎日のデータから自動で更新しています。'

export const metadata: Metadata = {
  title,
  description,
  alternates: { canonical: '/data' },
  // 画像は同じフォルダの opengraph-image.tsx。ここで images を書くとそちらが使われなくなる
  openGraph: { title: `${title} | くじのね`, description, url: 'https://kujinone.com/data', ...OG_BASE },
}

// X の投稿の返信リンクがこの id を指す（tools/x-posts/build.py の TRIVIA_ANCHORS）。id を変えるときは両方直す。
// 見出しは 20px の太字なので、スマホで1行に収まる14字くらいまで。
const SECTIONS = [
  { id: 'weekday', label: '何曜日に発売される？' },
  { id: 'last-one', label: 'ラストワン賞は、A賞より高い？' },
  { id: 'stores', label: 'どこで買える？' },
  { id: 'convenience', label: 'そのコンビニだけのくじは？' },
  { id: 'top-prize', label: 'いちばん相場が高い賞は？' },
  { id: 'draws', label: 'A賞が出るまで、何回引く？' },
  { id: 'price-week', label: '1週間で、相場はどう動く？' },
  { id: 'grade-ratio', label: '相場は、1回の値段の何倍？' },
] as const
type SectionId = (typeof SECTIONS)[number]['id']

const PAGE_SIZE = 1000

// PostgREST は1回に1,000行までしか返さないため、id 順に区切って全件取る。
// 取得に失敗したら throw する（ISR では前回の内容が残る。0件のまま「0本」と出さないため）。
async function fetchAll<T>(table: string, columns: string): Promise<T[]> {
  const rows: T[] = []
  for (let from = 0; ; from += PAGE_SIZE) {
    const { data, error } = await supabase.from(table).select(columns).order('id', { ascending: true }).range(from, from + PAGE_SIZE - 1)
    if (error) throw new Error(`/data: ${table}の取得に失敗しました: ${error.message}`)
    rows.push(...((data ?? []) as T[]))
    if (!data || data.length < PAGE_SIZE) return rows
  }
}

const num = { fontVariantNumeric: 'tabular-nums' as const }

/** 'YYYY-MM' → '2026年5月' */
const ym = (s: string) => `${s.slice(0, 4)}年${Number(s.slice(5, 7))}月`

function monthRange(from: string, to: string): string {
  return from.slice(0, 4) === to.slice(0, 4) ? `${ym(from)}〜${Number(to.slice(5, 7))}月` : `${ym(from)}〜${ym(to)}`
}

// 販売店の名前は、棒の横に収まるよう短くする（X の画像は元の名前のまま）
const STORE_SHORT: Record<string, string> = {
  一番くじ公式ショップ: '公式ショップ',
  'コンビニ（どこか1つ）': 'どこかのコンビニ',
  'ドラッグストア（一部）': 'ドラッグストア',
}

// 色：朱＝答えの行、灰＝そのほか（コラムの図と同じ）
const GRAY = '#B5ACA4'

// 見出しの行（11px）と数字の行（13px）で列をそろえるため、列の幅は px で書く
const CONV_COLS = '100px minmax(0, 1fr) 62px'
const RATIO_COLS = '76px minmax(0, 1fr) 48px 70px'

// ---------------------------------------------------------------- 部品

function Section({ id, children, more }: { id: SectionId; children: React.ReactNode; more?: { href: string; label: string } }) {
  const label = SECTIONS.find(s => s.id === id)!.label
  return (
    <section id={id} aria-labelledby={`${id}-h`} className="scroll-mt-4 px-4 pt-8">
      <h2 id={`${id}-h`} className="font-maru font-black text-[20px] leading-snug">{label}</h2>
      <div className="mt-2.5 rounded-lg border-[1.5px] border-line bg-white p-3.5 text-[13px] leading-relaxed" style={num}>
        {children}
      </div>
      {more && (
        <Link href={more.href} className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">
          {more.label}
        </Link>
      )}
    </section>
  )
}

// 答えの数字。大きな数字は1つだけにする
function Answer({ pre, big, post, sub }: { pre?: string; big: string; post?: string; sub: string }) {
  return (
    <>
      <p className="flex flex-wrap items-baseline gap-x-1.5 gap-y-1 leading-tight">
        {pre && <span className="text-[14px] font-bold">{pre}</span>}
        <b className="font-maru font-black text-[30px] leading-none text-shu-ink">{big}</b>
        {post && <span className="text-[14px] font-bold">{post}</span>}
      </p>
      <p className="mt-1.5 text-xs text-ink-2">{sub}</p>
    </>
  )
}

// 横の棒。数字は必ず文字でも出す（色や長さだけで読ませない）。長さは一番多い行を基準にする
function Bars({ rows, highlight, unit = '本', labelWidth }: { rows: { label: string; count: number; pct: number }[]; highlight?: string; unit?: string; labelWidth: string }) {
  const max = Math.max(1, ...rows.map(r => r.count))
  return (
    <div className="mt-3">
      {rows.map(r => (
        <div key={r.label} className="grid items-center gap-x-2.5 min-h-[30px]" style={{ gridTemplateColumns: `${labelWidth} minmax(0, 1fr) 92px` }}>
          <span className="text-[12.5px] font-bold leading-tight">{r.label}</span>
          <span className="h-3 rounded-md bg-rule overflow-hidden" aria-hidden="true">
            <span className="block h-full rounded-md" style={{ width: `${(r.count / max) * 100}%`, background: r.label === highlight ? 'var(--color-shu-fill)' : GRAY }} />
          </span>
          <span className="text-right text-xs text-ink-3 whitespace-nowrap">
            <b className="font-maru font-black text-[14px] text-sumi">{r.pct}%</b>（{r.count}{unit}）
          </span>
        </div>
      ))}
    </div>
  )
}

function Say({ children }: { children: React.ReactNode }) {
  return <p className="mt-3 text-[13px] leading-relaxed">{children}</p>
}

// 図の注。1文ごとに改行する
function Note({ lines }: { lines: (string | false | null | undefined)[] }) {
  const shown = lines.filter((l): l is string => !!l)
  return (
    <p className="mt-3 border-t border-rule pt-2 text-[11px] leading-[1.7] text-ink-2">
      {shown.map((l, i) => (
        <span key={i} className="block">{l}</span>
      ))}
    </p>
  )
}

function Swatch({ color }: { color: string }) {
  return <span className="kj-sw" style={{ background: color }} aria-hidden="true" />
}

// ---------------------------------------------------------------- ページ

export default async function DataPage() {
  const [kuji, prizes, history] = await Promise.all([
    fetchAll<StatKuji>('kuji', 'id, price, release_at, available_stores, updated_at'),
    fetchAll<StatPrize>('prizes', 'id, kuji_id, grade, auction_price_min, auction_price_updated_at'),
    fetchAll<StatPricePoint>('price_history', 'id, prize_id, price, recorded_at'),
  ])
  const s = computeKujiStats(kuji, prizes, history, todayJst())

  // 1. 曜日
  const wd = s.weekday
  const daysByCount = [...wd.days].sort((a, b) => b.count - a.count)
  const topDay = daysByCount[0]
  const secondDay = daysByCount[1]
  const topTwoTenths = wd.total ? pyRound(((topDay.count + secondDay.count) / wd.total) * 10) : 0

  // 2. ラストワン賞とA賞
  const lo = s.lastOneVsA
  const loParts = [
    { label: 'ラストワン賞が高い', count: lo.loHigher, color: 'var(--color-shu-fill)' },
    { label: 'A賞が高い', count: lo.aHigher, color: '#8A817A' },
    { label: '同じ', count: lo.same, color: '#D6D0CA' },
  ].map(p => ({ ...p, pct: lo.kuji ? pyRound((p.count / lo.kuji) * 100) : 0 }))

  // 3. 販売店
  const storeRows: Bar[] = s.stores.rows.map(r => ({ ...r, label: STORE_SHORT[r.label] ?? r.label }))
  const onlinePct = s.stores.rows.find(r => r.label === '一番くじONLINE')?.pct ?? 0

  // 4. コンビニ別
  const conv = s.convenience
  const convKuji = s.stores.rows.find(r => r.label === 'コンビニ（どこか1つ）')?.count ?? 0
  const onlySum = conv.rows.reduce((sum, r) => sum + r.only, 0)
  const onlyPct = convKuji ? pyRound((onlySum / convKuji) * 100) : 0
  const convMax = Math.max(1, ...conv.rows.map(r => r.total))
  const allOnly = conv.rows.find(r => r.total >= 5 && r.only === r.total)

  // 5. 相場1位の賞
  const topA = s.topPrize.rows.find(r => r.label === 'A賞')!

  // 7. 発売から1週間
  const pw = s.priceWeek

  // 8. 賞のランク別
  const gr = s.gradeRatio
  const unitPrice = Math.trunc(gr.medianPrice)
  const topGrade = [...gr.rows].sort((a, b) => b.medianRatio - a.medianRatio)[0]
  const ratioMax = Math.max(1, ...gr.rows.map(r => r.medianRatio))

  return (
    <main className="kj-text bg-ground pb-10">
      {/* 2026-12 の作り直し：上は墨色の帯（くじページ・ランキングと同じ） */}
      <header className="bg-sumi text-white px-4 pt-3 pb-5">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF] mb-2.5">
          <Link href="/" className="hover:text-white">ホーム</Link>
          <span aria-hidden="true">›</span>
          <span className="text-[#D6D3D1]">データで見る一番くじ</span>
        </nav>
        <h1 className="font-maru font-black text-[26px] leading-tight">データで見る一番くじ</h1>
        <p className="mt-2 text-[12.5px] leading-[1.75] text-[#D6D3D1]">
          くじのねが毎日集めている、一番くじの集計です。
          <br />
          数字は毎日、自動で計算し直しています。
        </p>
        {s.dataUpdatedAt && <p className="mt-2 text-[11px] text-[#BDB5AF]">最終更新 {jaMonthDay(s.dataUpdatedAt)}</p>}
      </header>

      <nav aria-labelledby="data-toc" className="mx-4 mt-5 rounded-lg border-[1.5px] border-line bg-white">
        <p id="data-toc" className="px-3.5 pt-2.5 pb-1.5 text-xs font-bold text-ink-2">
          {SECTIONS.length}つの集計
        </p>
        <ol>
          {SECTIONS.map((sec, i) => (
            <li key={sec.id} className="border-t border-rule">
              <a href={`#${sec.id}`} className="flex items-center gap-2.5 min-h-[42px] px-3.5 text-[13px] hover:text-shu-ink">
                <span className="w-4 flex-shrink-0 font-maru font-black text-shu-ink">{i + 1}</span>
                {sec.label}
              </a>
            </li>
          ))}
        </ol>
      </nav>

      <Section id="weekday" more={{ href: '/schedule', label: '今月・来月の発売日は、発売スケジュールで' }}>
        <Answer pre={`${topDay.label}が`} big={`${topDay.pct}%`} sub={`${monthRange(wd.from, wd.to)}の${wd.total}本`} />
        <Bars rows={wd.days.map(d => ({ ...d, label: d.label.slice(0, 1) }))} highlight={topDay.label.slice(0, 1)} labelWidth="1.4em" />
        <Say>{secondDay.label}と合わせると、{topTwoTenths}割です。</Say>
        <Note
          lines={[
            '発売日の曜日で数えています。',
            wd.hasFuture && `${Number(wd.to.slice(5, 7))}月は、発表済みの予定です。`,
          ]}
        />
      </Section>

      <Section id="last-one" more={{ href: '/blog/ichiban-kuji-last-one', label: 'ラストワン賞の狙い方と、費用の目安' }}>
        <Answer big={`${lo.loHigherPct}%`} post="のくじで、ラストワン賞が高い" sub={`両方に相場がある${lo.kuji}本のうち${lo.loHigher}本`} />
        <div className="mt-3 flex h-4 gap-0.5 overflow-hidden rounded-md" role="img" aria-label={loParts.map(p => `${p.label} ${p.pct}%（${p.count}本）`).join('、')}>
          {loParts.filter(p => p.count > 0).map(p => (
            <span key={p.label} style={{ width: `${p.pct}%`, minWidth: 3, background: p.color }} />
          ))}
        </div>
        <div className="kj-fig__legend" style={{ fontSize: 12 }}>
          {loParts.map(p => (
            <span key={p.label}>
              <Swatch color={p.color} />
              {p.label} {p.pct}%（{p.count}本）
            </span>
          ))}
        </div>
        <Say>真ん中の値で、A賞の{pyRound(lo.medianRatio, 1).toFixed(1)}倍です。</Say>
        <Note lines={[`${ym(lo.fromMonth)}以降に発売し、7日以上たったくじ。`, '相場は、ヤフオクの落札価格の真ん中の値です。']} />
      </Section>

      <Section id="stores" more={{ href: '/schedule', label: 'くじごとの販売店は、発売スケジュールで' }}>
        <Answer big={`${onlinePct}%`} post="のくじが、一番くじONLINEで買える" sub={`${ym(s.stores.fromMonth)}以降に発売の${s.stores.kuji}本`} />
        <Bars rows={storeRows} highlight="一番くじONLINE" labelWidth="8em" />
        <Note lines={['販売店は、一番くじ公式サイトの掲載どおりです。', '店によっては、置いていないこともあります。']} />
      </Section>

      <Section id="convenience" more={{ href: '/store', label: '取扱店から一番くじを探す' }}>
        <Answer big={`${onlyPct}%`} post="のくじが、1つのコンビニだけ" sub={`コンビニで買える${convKuji}本のうち${onlySum}本`} />
        <div className="mt-3 grid gap-x-2.5 text-[11px] text-ink-2" style={{ gridTemplateColumns: CONV_COLS }}>
          <span />
          <span />
          <span className="text-right">だけ／全部</span>
        </div>
        {conv.rows.map(r => (
          <div key={r.label} className="grid items-center gap-x-2.5 min-h-[30px]" style={{ gridTemplateColumns: CONV_COLS }}>
            <span className="text-[12.5px] font-bold leading-tight">{r.label}</span>
            <span className="flex h-3 gap-0.5" aria-hidden="true">
              {r.only > 0 && <span className="rounded-sm" style={{ width: `${(r.only / convMax) * 100}%`, background: 'var(--color-shu-fill)' }} />}
              {r.total - r.only > 0 && <span className="rounded-sm" style={{ width: `${((r.total - r.only) / convMax) * 100}%`, background: GRAY }} />}
            </span>
            <span className="text-right text-xs text-ink-3 whitespace-nowrap">
              <b className="font-maru font-black text-[14px] text-sumi">{r.only}</b>／{r.total}本
            </span>
          </div>
        ))}
        <div className="kj-fig__legend" style={{ fontSize: 12 }}>
          <span>
            <Swatch color="var(--color-shu-fill)" />
            そのコンビニだけ
          </span>
          <span>
            <Swatch color={GRAY} />
            ほかのコンビニにもある
          </span>
        </div>
        {allOnly && <Say>{allOnly.label}は、{allOnly.total}本すべてがそこだけ。</Say>}
        {conv.pairs.length > 0 && (
          <>
            <div className="kj-fig__sec">いっしょに置かれやすい組み合わせ</div>
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {conv.pairs.map(p => (
                <li key={p.label} className="rounded-md bg-ground px-2 py-1 text-xs text-ink-3">
                  {p.label} <b className="text-sumi">{p.count}本</b>
                </li>
              ))}
            </ul>
          </>
        )}
        <Note lines={['販売店は、一番くじ公式サイトの掲載どおりです。', '「だけ」のくじも、ONLINEや書店にあることがあります。']} />
      </Section>

      <Section id="top-prize" more={{ href: '/ranking/wanted', label: '人気の賞と今の相場は、欲しい賞ランキングで' }}>
        <Answer big={`${topA.pct}%`} post="のくじで、A賞がいちばん高い" sub={`賞が4つ以上ある${s.topPrize.kuji}本（ラストワン賞は除く）`} />
        <Bars rows={s.topPrize.rows} highlight="A賞" labelWidth="4.4em" />
        <Say>ほかは、B賞から下の賞がいちばん高いくじです。</Say>
        <Note lines={[`${ym(s.topPrize.fromMonth)}以降に発売し、7日以上たったくじ。`, '相場は、ヤフオクの落札価格の真ん中の値です。']} />
      </Section>

      <Section id="draws" more={{ href: '/calc', label: '賞と残りの本数を選んで計算する' }}>
        <div className="kj-formula" style={{ marginTop: 0 }}>
          <b style={{ fontSize: 15 }}>（総本数＋1）÷（A賞の本数＋1）</b>
          <small>総本数は、仮に80本</small>
        </div>
        <div className="mt-3 grid items-baseline gap-y-2" style={{ gridTemplateColumns: 'minmax(0, 1fr) auto' }}>
          {[1, 2, 3].map(k => {
            const avg = expectedDraws(80, k)
            return (
              <div key={k} className="contents">
                <span className="text-ink-3">A賞が{k}本</span>
                <span className="text-right font-maru font-black text-[17px]">平均{Number.isInteger(avg) ? avg : avg.toFixed(1)}回目</span>
              </div>
            )
          })}
        </div>
        <Note
          lines={[
            '総本数は公表されていないので、80本は仮定です。',
            '引いたくじは、箱に戻りません。',
            'そのため80÷1ではなく、81÷2で40.5回になります。',
          ]}
        />
      </Section>

      <Section id="price-week" more={{ href: '/blog/ichiban-kuji-price-drop', label: '相場が下がりやすい時期' }}>
        {pw ? (
          <>
            <Answer big={`${pw.down.pct}%`} post="の賞が、7日後に下がった" sub={`発売日と7日後に相場がある${pw.prizes}賞（${pw.kuji}本）`} />
            <div className="kj-stack" role="img" aria-label={`下がった${pw.down.pct}%、ほぼ同じ${pw.flat.pct}%、上がった${pw.up.pct}%`}>
              {[
                { bar: pw.down, cls: 'kj-stack__down' },
                { bar: pw.flat, cls: 'kj-stack__flat' },
                { bar: pw.up, cls: 'kj-stack__up' },
              ]
                .filter(x => x.bar.count > 0)
                .map(x => (
                  <span key={x.cls} className={x.cls} style={{ width: `${x.bar.pct}%` }}>
                    {x.bar.pct >= 10 ? `${x.bar.pct}%` : ''}
                  </span>
                ))}
            </div>
            <div className="kj-fig__legend" style={{ fontSize: 12 }}>
              <span>
                <Swatch color="var(--color-down)" />
                下がった {pw.down.count}賞
              </span>
              <span>
                <Swatch color="#D6D0CA" />
                ほぼ同じ {pw.flat.count}賞
              </span>
              <span>
                <Swatch color="var(--color-shu-fill)" />
                上がった {pw.up.count}賞
              </span>
            </div>
            <Say>真ん中の賞で、発売日の約{pw.medianTenths}割です。</Say>
            <Note
              lines={[
                `${pw.fromMonth === pw.toMonth ? `${pw.fromMonth}月` : `${pw.fromMonth}〜${pw.toMonth}月`}に発売したくじの賞です。`,
                'ほぼ同じは、発売日から±5%未満。',
                '7日で最高値が最安値の3倍以上の賞は、除きました。',
                '別の品が混ざっている見込みが高いためです。',
              ]}
            />
          </>
        ) : (
          <p>発売日と7日後の両方に相場がある賞が、まだありません。</p>
        )}
      </Section>

      <Section id="grade-ratio" more={{ href: '/calc', label: '狙いの賞が出るまでの平均回数は、計算ページで' }}>
        {topGrade && (
          <Answer pre={`${topGrade.label}は、1回の`} big={`${topGrade.medianRatio}倍`} sub={`${ym(gr.fromMonth)}以降に発売の${gr.kuji}本・${gr.prizes.toLocaleString()}賞`} />
        )}
        <div className="mt-3 grid gap-x-2.5 text-[11px] text-ink-2" style={{ gridTemplateColumns: RATIO_COLS }}>
          <span />
          <span />
          <span className="text-right">何倍</span>
          <span className="text-right whitespace-nowrap">{unitPrice}円なら</span>
        </div>
        {gr.rows.map(r => (
          <div key={r.label} className="grid items-center gap-x-2.5 min-h-[34px]" style={{ gridTemplateColumns: RATIO_COLS }}>
            <span className="text-[12.5px] font-bold leading-tight">{r.label}</span>
            <span className="h-3 rounded-md bg-rule overflow-hidden" aria-hidden="true">
              <span className="block h-full rounded-md" style={{ width: `${(r.medianRatio / ratioMax) * 100}%`, background: r.label === topGrade?.label ? 'var(--color-shu-fill)' : GRAY }} />
            </span>
            <span className="text-right font-maru font-black text-[14px] whitespace-nowrap">{r.medianRatio}倍</span>
            <span className="text-right text-xs text-ink-3 whitespace-nowrap">約{r.yen.toLocaleString()}円</span>
          </div>
        ))}
        <Note
          lines={[
            '相場を、そのくじの1回の値段で割った倍率です。',
            'どれも、真ん中の値です。',
            `「${unitPrice}円なら」は、1回の値段の真ん中の値で換算。`,
          ]}
        />
      </Section>

      <section aria-labelledby="how-h" className="px-4 pt-10">
        <h2 id="how-h" className="font-maru font-black text-[17px]">集計の方法</h2>
        <ul className="mt-2.5 space-y-1 text-[12.5px] leading-[1.85] text-ink-3">
          <li>発売日・値段・販売店・賞は、公式サイトの掲載から。</li>
          <li>毎日、取り直しています。</li>
          <li>相場は、ヤフオクの落札価格の真ん中の値です。</li>
          <li>発売から7日以上たったくじの賞だけを使います。</li>
          <li>割合は四捨五入なので、足して100%にならないことも。</li>
          <li>
            <a href={X_URL} target="_blank" rel="noopener noreferrer" className="text-shu-ink hover:underline">
              X（{X_HANDLE}）
            </a>
            の豆知識も、同じ計算です。
          </li>
          <li>数字は、投稿した時点のものです。</li>
        </ul>
        <Link href="/method" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">
          期待値の計算方法とデータの出どころ
        </Link>
      </section>
    </main>
  )
}
