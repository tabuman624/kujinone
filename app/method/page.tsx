import type { Metadata } from 'next'
import Link from 'next/link'
import { supabase } from '../lib/supabase'
import { jaFullDate } from '../lib/jst'

export const metadata: Metadata = {
  title: '期待値の計算方法',
  description: '一番くじの「狙い賞が当たるまでの平均回数」をどう計算しているか、計算式・データの出典・計算の限界まで正直に解説します。',
  alternates: { canonical: '/method' },
}

// データの更新頻度は1日1回のcronなので、頻繁な再検証は不要。
export const revalidate = 86400

// 2026-12 の作り直し（「景品の札」の見た目と、1文1行の書き方）。
// 書いてある中身は、今の作りに合わせている。変えたら、ここも直す。
// - 平均の回数・ラストワン賞の費用と分かれ目：app/kuji/[id]/BeforeDraw.tsx、app/lib/ev.ts
// - 買うなら／売るなら：app/kuji/[id]/PrizeBoard.tsx、app/lib/priceFreshness.ts（60日・5倍）
// - 落札を取り直す間隔：app/api/cron/update-prices/route.ts
// - 販売価格の取り直し：app/api/market-price/route.ts（計算ページから）、scripts/fetch_prize_prices.py
// - まとめ売り・別のくじの品を除く：app/lib/priceMatch.ts

function Section({ id, title, children }: { id: string; title: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="px-4 pt-9">
      <h2 id={id} className="font-maru font-black text-[20px] leading-snug">{title}</h2>
      {children}
    </section>
  )
}

// 本文。1文ごとに改行する
function Lines({ lines }: { lines: React.ReactNode[] }) {
  return (
    <p className="mt-3 text-[14px] leading-[1.9]">
      {lines.map((l, i) => (
        <span key={i} className="block">{l}</span>
      ))}
    </p>
  )
}

function Way({ name, what, note }: { name: string; what: string; note: string }) {
  return (
    <div className="kj-ways__row">
      <span className="kj-ways__name">{name}</span>
      <span className="kj-ways__what">
        <b>{what}</b>
        {note}
      </span>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-md bg-ground px-3 py-2.5">
      <p className="text-[11px] text-ink-2">{label}</p>
      <p className="mt-0.5 font-maru font-black text-[17px] tabular-nums">{value}</p>
    </div>
  )
}

export default async function MethodPage() {
  const [
    { count: kujiCount },
    { count: priceHistoryCount },
    { data: maxKuji },
    { data: maxMarket },
    { data: maxAuction },
  ] = await Promise.all([
    supabase.from('kuji').select('*', { count: 'exact', head: true }),
    supabase.from('price_history').select('*', { count: 'exact', head: true }),
    supabase.from('kuji').select('updated_at').order('updated_at', { ascending: false }).limit(1),
    supabase.from('prizes').select('market_price_updated_at').not('market_price_updated_at', 'is', null).order('market_price_updated_at', { ascending: false }).limit(1),
    supabase.from('prizes').select('auction_price_updated_at').not('auction_price_updated_at', 'is', null).order('auction_price_updated_at', { ascending: false }).limit(1),
  ])

  // 「最終更新」は必ずデータ自身のタイムスタンプを使う。レンダー時刻を出すと
  // revalidateを伸ばした途端に「毎日更新」という虚偽表示になるため（ADSENSE_SPEC B-3参照）。
  const productLastUpdated = maxKuji?.[0]?.updated_at ?? null
  const priceTimestamps = [maxMarket?.[0]?.market_price_updated_at, maxAuction?.[0]?.auction_price_updated_at].filter((t): t is string => !!t)
  const priceLastUpdated = priceTimestamps.length > 0 ? priceTimestamps.sort().at(-1)! : null

  return (
    <main className="kj-text bg-ground pb-10">
      {/* 上は墨色の帯（くじページ・ランキングと同じ） */}
      <header className="bg-sumi text-white px-4 pt-3 pb-5">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF] mb-2.5">
          <Link href="/" className="hover:text-white">ホーム</Link>
          <span aria-hidden="true">›</span>
          <span className="text-[#D6D3D1]">期待値の計算方法</span>
        </nav>
        <h1 className="font-maru font-black text-[26px] leading-tight">期待値の計算方法</h1>
        <p className="mt-2 text-[12.5px] leading-[1.75] text-[#D6D3D1]">
          くじのねの数字を、どう出しているか。
          <br />
          式と、データの出どころをまとめました。
        </p>
      </header>

      <Section id="m-numbers" title="出している数字">
        <div className="kj-fig">
          <div className="kj-fig__title">くじのページと計算ページの数字</div>
          <div className="mt-1.5">
            <Way name="平均の回数" what="目当ての賞が、何回目に出るか" note="目当ての賞が1〜3本のとき" />
            <Way name="買うなら" what="いま売られている値段" note="賞ごとの相場" />
            <Way name="売るなら" what="ヤフオクで売れた値段" note="賞ごとの相場と、その上げ下げ" />
            <Way name="ラストワン賞" what="確実に取る費用" note="残りを全部、自分で引いたとき" />
          </div>
        </div>
        <Lines lines={['1回あたりの損得は、出していません。', '賞ごとの残りが、わからないからです。', 'かわりに、目当ての賞ごとの数字を出します。']} />
        <Lines
          lines={[
            'ラストワン賞は、最後の1本を引いた人の賞。',
            '確率では表せないので、費用で見せています。',
            '途中でほかの人が引けば、もっと安く済みます。',
            '相場があれば、見合う残りの本数も出します。',
          ]}
        />
      </Section>

      <Section id="m-formula" title="計算の式">
        <div className="kj-fig">
          <div className="kj-fig__title">目当ての賞が出るまでの、平均の回数</div>
          <div className="kj-formula">
            <b>（残り＋1）÷（目当ての本数＋1）</b>
          </div>
          <p className="kj-formula__ex">
            残り80本で、目当てが1本なら
            <br />
            <b>81÷2＝平均40.5回目</b>
          </p>
        </div>
        <div className="kj-fig">
          <div className="kj-fig__title">ラストワン賞を確実に取る費用</div>
          <div className="kj-formula">
            <b>残りの本数×1回の値段</b>
          </div>
          <p className="kj-formula__ex">
            残り10本・1回850円なら
            <br />
            <b>8,500円</b>
          </p>
        </div>
        <Lines
          lines={[
            '引いたくじは、箱に戻りません。',
            '引くほど残りが減るので、80÷1にはならない。',
            <>
              ＋1のわけは、「
              <Link href="/blog/ichiban-kuji-how-many" className="text-shu-ink underline underline-offset-[3px] decoration-1">
                何回引けば当たる？
              </Link>
              」へ。
            </>,
          ]}
        />
      </Section>

      <Section id="m-source" title="データの出どころ">
        <div className="kj-fig">
          <div className="kj-fig__title">どこから取っているか</div>
          <div className="mt-1.5">
            <Way name="くじと賞" what="一番くじ公式サイトの掲載" note="毎日1回、取り直す" />
            <Way name="売れた値段" what="ヤフオクの落札価格" note="同じ賞の落札の、真ん中の値" />
            <Way name="売っている値段" what="通販の販売価格" note="Yahoo!ショッピングなど" />
          </div>
        </div>
        <div className="kj-fig">
          <div className="kj-fig__title">ヤフオクの落札を取り直す間隔</div>
          <div className="kj-vtl">
            <div className="kj-vtl__stage kj-vtl__stage--goal">
              <span className="kj-vtl__when">〜7日</span>
              <span className="kj-vtl__items">
                <span>毎日、すべての賞</span>
              </span>
            </div>
            <div className="kj-vtl__stage">
              <span className="kj-vtl__when">8〜30日</span>
              <span className="kj-vtl__items">
                <span>毎日、少しずつ順番に</span>
              </span>
            </div>
            <div className="kj-vtl__stage">
              <span className="kj-vtl__when">31〜90日</span>
              <span className="kj-vtl__items">
                <span>土曜日に、少しずつ順番に</span>
              </span>
            </div>
            <div className="kj-vtl__stage">
              <span className="kj-vtl__when">91日〜</span>
              <span className="kj-vtl__items">
                <span>月に1回ほど、上位の賞</span>
              </span>
            </div>
          </div>
          <figcaption>日数は、発売日から数えています。</figcaption>
        </div>
        <Lines
          lines={[
            '上位の賞は、A〜C賞とラストワン賞です。',
            'この30日に見られたくじに限ります。',
          ]}
        />
        <Lines
          lines={[
            'よく見られているくじは、別の枠です。',
            '31日をすぎても、毎日少しずつ取り直します。',
            '計算ページを開いたときも、販売価格を取り直す。',
          ]}
        />
        <Lines
          lines={[
            'まとめ売りや、別のくじの品は除きます。',
            '60日をすぎた相場は、計算に使いません。',
            '販売価格と落札価格が5倍以上ちがうと、出さない。',
            'どちらかを取り違えている見込みが高いためです。',
          ]}
        />
      </Section>

      <Section id="m-unknown" title="わからないこと">
        <div className="kj-fig">
          <div className="kj-fig__title">仮定で計算しているもの</div>
          <div className="mt-1.5">
            <Way name="総本数" what="公表されていない" note="80本と仮定。わかるくじは、その本数" />
            <Way name="店の残り" what="店ごとにちがう" note="店頭の掲示を見て、計算ページへ" />
            <Way name="相場" what="毎日動く" note="売り買いの値段と、ちがうことも" />
          </div>
        </div>
        <Lines lines={['わからない数字は、仮定だと書いています。']} />
      </Section>

      <Section id="m-stance" title="このサイトの立場">
        <Lines
          lines={[
            'くじのねは、引くことをすすめていません。',
            '数字にまちがいがあることも、あります。',
            '引くかどうかは、ご自身で決めてください。',
          ]}
        />
        <Link href="/about" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">
          このサイトについて
        </Link>
      </Section>

      <Section id="m-amount" title="データの量">
        <div className="mt-3 grid grid-cols-2 gap-2 rounded-lg border-[1.5px] border-line bg-white p-3">
          <Stat label="掲載しているくじ" value={`${(kujiCount ?? 0).toLocaleString()}件`} />
          <Stat label="相場の記録" value={`${(priceHistoryCount ?? 0).toLocaleString()}件`} />
          {productLastUpdated && <Stat label="くじの最終更新" value={jaFullDate(productLastUpdated)} />}
          {priceLastUpdated && <Stat label="相場の最終更新" value={jaFullDate(priceLastUpdated)} />}
        </div>
        <Lines lines={['公式サイトと相場を、毎日自動で集めています。']} />
      </Section>
    </main>
  )
}
