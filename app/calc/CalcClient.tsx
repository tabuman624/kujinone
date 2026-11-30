"use client"

import Image from "next/image"
import { useEffect, useMemo, useRef, useState, Suspense } from "react"
import { useSearchParams, useRouter } from "next/navigation"
import Link from "next/link"
import { supabase } from "../lib/supabase"
import AffiliateAnchor from "../components/AffiliateAnchor"
import BuybackLink from "../components/BuybackLink"
import GradeTag from "../components/GradeTag"
import XIcon from "../components/XIcon"
import { buildTitleKeyword, buildPrizeKeyword } from "../lib/searchKeyword"
import { expectedDraws } from "../lib/ev"
import { jaMonthDay, todayJst } from "../lib/jst"
import { trackInterest } from "../lib/trackInterest"

// 計算ページ（2026-12 の作り直し。キャンバス「くじページの新しい形」の計算ページと同じ見た目）。
// 計算のしかた・相場の取り直し・注目の記録・X のシェアは前と同じ。見た目と並べ方だけを変えた。
// - 上は墨色の帯。くじを選んでいるときは、くじの画像・名前と、総本数の＋−をここに置く。
// - 狙いの賞を選ぶ一覧は、くじページと同じ「1つの賞を1行」に。賞を押して選び、右の＋−で残りの本数を変える。
// - 結果は大きな数字1つ（平均○回目・約○円）。数が変わると、前の数から数え直す（カウントアップ）。
// - 選んだ賞の相場は「お店で売られている値段」と「ヤフオクで売れた値段」を2つ並べる。
// 楽天のボタンは、くじページ（11/28）と同じく外した。

type Kuji = {
  id: number; title: string; price: number; release_at: string; image_url: string | null
  total_count: number | null
  total_count_source: 'measured' | 'default' | null
}
type Prize = {
  id: number; name: string; grade: string; total: number
  market_price?: number | null       // Yahoo!ショッピング（売られている値段）
  auction_price_min?: number | null  // ヤフオクの落札（中央値）
  auction_price_max?: number | null
}
type PrizeWithInput = Prize & { checked: boolean; remaining: string }

function prefersReducedMotion(): boolean {
  return typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
}

// 数が変わったら、前に出ていた数から新しい数まで数え直す
function useCountUp(value: number, duration = 500) {
  const [n, setN] = useState(value)
  const shown = useRef(value)
  useEffect(() => {
    // 「視差効果を減らす」の人には、数え直さずにすぐ新しい数を出す
    const ms = prefersReducedMotion() ? 0 : duration
    const from = shown.current
    const start = performance.now()
    let raf = 0
    const tick = (t: number) => {
      const p = ms === 0 ? 1 : Math.min(1, (t - start) / ms)
      const cur = from + (value - from) * (1 - Math.pow(1 - p, 3))
      shown.current = cur
      setN(p === 1 ? value : cur)
      if (p < 1) raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [value, duration])
  return n
}

function Stepper({ value, onChange, min = 0, max = 999, label, dark = false }: {
  value: string; onChange: (v: string) => void; min?: number; max?: number; label: string; dark?: boolean
}) {
  const v = parseInt(value)
  const n = isNaN(v) ? 0 : v
  const btn = `w-10 h-10 rounded-md text-lg leading-none flex items-center justify-center press ${dark ? "bg-[#57534E] text-white" : "bg-ground text-sumi"}`
  return (
    <span className="inline-flex items-center gap-0.5 flex-shrink-0">
      <button type="button" aria-label={`${label}を1減らす`} onClick={() => onChange(String(Math.max(min, n - 1)))} className={btn}>−</button>
      <input
        type="number"
        inputMode="numeric"
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={`w-11 text-center font-maru font-black text-base bg-transparent outline-none tabular-nums ${dark ? "text-white" : "text-sumi"}`}
      />
      <button type="button" aria-label={`${label}を1増やす`} onClick={() => onChange(String(Math.min(max, n + 1)))} className={btn}>＋</button>
    </span>
  )
}

// 平均回数の表示。整数ならそのまま、端数があれば小数第1位まで（40.5回など）。
function formatTimes(value: number, final: number): string {
  return Number.isInteger(final) ? String(Math.round(value)) : value.toFixed(1)
}

function ResultCard({ lead, expected, times, detail, children }: {
  lead: string; expected: number; times: number; detail: string; children?: React.ReactNode
}) {
  const animExp = useCountUp(expected, 600)
  const animTimes = useCountUp(times, 500)
  return (
    <div className="bg-white border-[1.5px] border-line rounded-lg p-4" aria-live="polite">
      <p className="text-xs font-bold text-ink-2">{lead}</p>
      <div className="flex items-baseline justify-between gap-3 mt-1.5">
        <span className="font-maru font-black text-[30px] leading-tight tabular-nums">平均{formatTimes(animTimes, times)}回目</span>
        <span className="font-maru font-black text-[22px] text-shu-ink tabular-nums whitespace-nowrap">約{Math.round(animExp).toLocaleString()}円</span>
      </div>
      <p className="mt-1.5 text-[11px] text-ink-2 tabular-nums">{detail}</p>
      {children}
    </div>
  )
}

function EmptyResult({ title, hint }: { title: string; hint: string }) {
  return (
    <div className="bg-white border-[1.5px] border-dashed border-line rounded-lg px-4 py-6 text-center">
      <p className="font-maru font-black text-base">{title}</p>
      <p className="mt-1.5 text-xs text-ink-2">{hint}</p>
    </div>
  )
}

// 相場のリンクの計測（前と同じイベント名）。ヤフオクはアフィリエイトではないので、別のイベントにする
function trackAffiliateClick(label: string) {
  window.gtag?.('event', 'affiliate_click', { link_label: label, page_path: window.location.pathname })
}
function trackMarketLinkClick(label: string) {
  window.gtag?.('event', 'market_link_click', { link_label: label, page_path: window.location.pathname })
}

function buildYahooAuctionUrl(kujiTitle: string, prize: PrizeWithInput): string {
  const keyword = buildPrizeKeyword(kujiTitle, prize.grade, prize.name)
  return `https://auctions.yahoo.co.jp/search/search?p=${encodeURIComponent(keyword)}&va=${encodeURIComponent(keyword)}&istatus=1`
}

function buildYahooShoppingAffUrl(kujiTitle: string, prize: PrizeWithInput): string {
  const keyword = buildPrizeKeyword(kujiTitle, prize.grade, prize.name)
  return `https://af.moshimo.com/af/c/click?a_id=5570999&p_id=1225&pc_id=1925&pl_id=18502&url=${encodeURIComponent(`https://shopping.yahoo.co.jp/search?p=${encodeURIComponent(keyword)}`)}`
}

function MarketPrices({ prizes, loading, kujiTitle }: { prizes: PrizeWithInput[]; loading: boolean; kujiTitle: string }) {
  if (prizes.length === 0) return null
  const hasAnyData = prizes.some(p => p.market_price != null || p.auction_price_min != null)
  const cell = "block px-2.5 py-2 bg-ground rounded-md text-sumi hover:text-shu-ink"
  return (
    <div className="bg-white border-[1.5px] border-line rounded-lg mt-3">
      <p className="px-3 pt-2.5 pb-2 text-xs font-bold text-ink-2">選んだ賞の相場</p>
      {loading ? (
        <p className="border-t border-rule px-3 py-3 text-xs text-ink-2">相場を取りに行っています…</p>
      ) : hasAnyData ? (
        prizes.map(prize => {
          if (prize.market_price == null && prize.auction_price_min == null) return null
          return (
            <div key={prize.id} className="border-t border-rule px-3 pt-2 pb-2.5">
              <p className="flex items-center gap-1.5 min-w-0">
                <GradeTag grade={prize.grade} />
                <span className="text-[13px] font-bold truncate">{prize.name}</span>
              </p>
              <div className="grid grid-cols-2 gap-1.5 mt-1.5">
                {prize.market_price != null ? (
                  <a
                    href={buildYahooShoppingAffUrl(kujiTitle, prize)}
                    target="_blank"
                    rel="noopener noreferrer sponsored"
                    className={cell}
                    onClick={() => trackAffiliateClick(`Yahoo! Shoppingで探す【PR】_${kujiTitle}`)}
                  >
                    <span className="block text-[11px] text-ink-2">お店で売られている値段</span>
                    <span className="font-maru font-black text-[17px] tabular-nums">約¥{prize.market_price.toLocaleString()}</span>
                  </a>
                ) : (
                  <span className="block px-2.5 py-2 bg-ground rounded-md text-[11px] text-ink-2">お店の値段はまだありません</span>
                )}
                {prize.auction_price_min != null ? (
                  <a
                    href={buildYahooAuctionUrl(kujiTitle, prize)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={cell}
                    onClick={() => trackMarketLinkClick(`ヤフオクで探す_${kujiTitle}`)}
                  >
                    <span className="block text-[11px] text-ink-2">ヤフオクで売れた値段</span>
                    <span className="font-maru font-black text-[17px] tabular-nums">約¥{prize.auction_price_min.toLocaleString()}</span>
                  </a>
                ) : (
                  <span className="block px-2.5 py-2 bg-ground rounded-md text-[11px] text-ink-2">落札はまだありません</span>
                )}
              </div>
            </div>
          )
        })
      ) : (
        <p className="border-t border-rule px-3 py-3 text-xs text-ink-2">相場はまだ見つかっていません。</p>
      )}
      <p className="border-t border-rule px-3 pt-2 pb-2.5 text-[11px] text-ink-2">お店の値段を押すと、Yahoo!ショッピングが開きます【PR】</p>
    </div>
  )
}

// targetGradeは「・」区切りで複数賞を連結したgradeStr。計算ロジック上、
// liveResultのtimesは「選んだ賞の残数を合算した母集団のうち、いずれか1つが
// 最初に出るまでの平均回数」(負の超幾何分布)なので、複数選択時は「のいずれか」
// を明示しないと「両方当たるまで」と誤読される。
// X の文字数の数え方：日本語などは1文字2、URLは長さに関係なく23、上限280（tools/x-posts/build.py の xw と同じ）。
// 末尾に X が付ける「via @kujinone」（intent の via）の分も残しておく。
const X_LIMIT = 280
const VIA = "kujinone"
function xWeight(s: string): number {
  let t = 0
  for (const ch of s.replace(/https?:\/\/\S+/g, "x".repeat(23))) {
    const c = ch.codePointAt(0)!
    t += c <= 4351 || (8192 <= c && c <= 8205) || (8208 <= c && c <= 8223) || (8242 <= c && c <= 8247) ? 1 : 2
  }
  return t
}

function buildShareText(kujiTitle: string, kujiId: number, targetGrade: string, expected: number): string {
  const isMultiple = targetGrade.includes("・")
  const verb = isMultiple ? "のいずれかが当たるまでの平均費用" : "が当たるまでの平均費用"
  const amount = `約${expected.toLocaleString()}円`
  // シェアされた投稿から来た人を GA4 で数えるための印（X の週次投稿と同じ utm_source/medium）
  const url = `https://kujinone.com/kuji/${kujiId}?utm_source=x&utm_medium=social&utm_campaign=share&utm_content=calc`
  const build = (title: string) => `【${title}】\n${targetGrade}${verb}：${amount}\n\n#一番くじ\n${url}`
  const budget = X_LIMIT - xWeight(` via @${VIA}`)

  let title = kujiTitle
  let text = build(title)
  while (xWeight(text) > budget && title.length > 0) {
    title = title.slice(0, -1)
    text = build(`${title}…`)
  }
  return text
}

function ShareResultButton({ kujiId, kujiTitle, targetGrade, expected }: { kujiId: number; kujiTitle: string; targetGrade: string; expected: number }) {
  const intentUrl = `https://x.com/intent/post?text=${encodeURIComponent(buildShareText(kujiTitle, kujiId, targetGrade, expected))}&via=${VIA}`
  return (
    <a
      href={intentUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center gap-2 h-11 mt-3.5 border-[1.5px] border-line rounded-md text-[13px] font-bold text-sumi hover:text-shu-ink press"
    >
      <XIcon className="w-4 h-4" />
      この結果をXでシェア
    </a>
  )
}

function ShopLinks({ title }: { title: string }) {
  useEffect(() => {
    (window as unknown as { a8linkmgr?: (o: { config_id: string }) => void }).a8linkmgr?.({ config_id: 'xLVEUKG6qLmgP54TvR6L' })
  }, [title])

  const keyword = buildTitleKeyword(title)
  // link_label は前と同じ（「〜で相場を見る【PR】_くじの名前」）
  const links = [
    { label: "メルカリ", event: "メルカリで相場を見る【PR】", href: `https://px.a8.net/svt/ejp?a8mat=4B3MEQ+DIF6SA+5LNQ+5YJRM&a8ejpredirect=${encodeURIComponent(`https://jp.mercari.com/search?keyword=${encodeURIComponent(keyword)}`)}` },
    { label: "駿河屋", event: "駿河屋で相場を見る【PR】", href: `https://affiliate.suruga-ya.jp/modules/af/af_jump.php?user_id=5303&goods_url=https%3A%2F%2Fwww.suruga-ya.jp%2Fsearch%3Fsearch_word%3D${encodeURIComponent(keyword)}` },
    { label: "Yahoo!", event: "Yahoo!ショッピングで見る【PR】", href: `https://af.moshimo.com/af/c/click?a_id=5570999&p_id=1225&pc_id=1925&pl_id=18502&url=${encodeURIComponent(`https://shopping.yahoo.co.jp/search?p=${encodeURIComponent(keyword)}`)}` },
  ]
  return (
    <div className="bg-white border-[1.5px] border-line rounded-lg mt-3">
      <div className="px-3 pt-2.5 pb-3">
        <p className="mb-2 text-xs font-bold text-ink-2">くじ全体をお店で探す【PR】</p>
        <div className="grid grid-cols-3 gap-1.5">
          {links.map(l => (
            <AffiliateAnchor key={l.label} href={l.href} eventLabel={`${l.event}_${title}`} className="flex items-center justify-center h-11 rounded-md bg-ground text-[13px] font-bold text-sumi hover:text-shu-ink">
              {l.label}
            </AffiliateAnchor>
          ))}
        </div>
      </div>
      <div className="border-t border-rule px-3 pt-2.5 pb-3">
        <p className="mb-2 text-xs font-bold text-ink-2">まとめて売る</p>
        <BuybackLink tone="plain" eventLabel={`買取_フィギュア買取ネット_${title}`} />
      </div>
      <div className="border-t border-rule px-3 py-1">
        {[
          { href: '/blog/ichiban-kuji-sell-where', label: '駿河屋・メルカリ・ヤフオク比較と高く売るコツ' },
          { href: '/blog/kuji-vs-mercari', label: 'メルカリ・駿河屋・ヤフオクで相場を調べる方法' },
        ].map(item => (
          <Link key={item.href} href={item.href} className="flex items-center justify-between gap-2 min-h-11 text-xs text-ink-3 hover:text-shu-ink">
            {item.label}<span aria-hidden="true" className="text-shu-ink">→</span>
          </Link>
        ))}
      </div>
    </div>
  )
}

function Header({ back, children }: { back?: () => void; children?: React.ReactNode }) {
  return (
    <header className="bg-sumi text-white px-4 pt-3 pb-5">
      {back && (
        <button type="button" onClick={back} className="inline-flex items-center min-h-8 text-xs text-[#BDB5AF] hover:text-white">← 戻る</button>
      )}
      <h1 className="font-maru font-black text-2xl mt-0.5">期待値を計算する</h1>
      {children}
    </header>
  )
}

// くじを選ばずに数字だけで計算する画面。kuji_id が無いとき（と、くじの読み込み中）に出す。
// useSearchParams を使わないので、サーバーで HTML に描ける（CalcClient の Suspense の fallback にも使う）。
function ManualCalc() {
  const [manualTotal, setManualTotal] = useState("")
  const [manualTarget, setManualTarget] = useState("")
  const [manualPrice, setManualPrice] = useState("800")

  const manualLive = useMemo(() => {
    const total = parseInt(manualTotal)
    const target = parseInt(manualTarget)
    const price = parseInt(manualPrice)
    if (isNaN(total) || isNaN(target) || isNaN(price) || target <= 0 || total <= 0 || target > total) return null
    const times = expectedDraws(total, target)
    const expected = Math.round(times * price)
    return { expected, times, total, target, price }
  }, [manualTotal, manualTarget, manualPrice])

  // プリセットは直近発売くじ100件の実データ(2026-10時点)の頻出値を元にした固定値。
  // total_countは現状ほぼ全件が仕様未公開による仮置き80本のため、実データそのままだと
  // 選択肢が80本の1つに潰れてしまう。手動入力は仮シナリオを試す用途もあるため、
  // 50・70本も選べるよう残している。
  const totalPresets = [50, 70, 80, 100]
  const pricePresets = [750, 790, 800, 850]
  const chip = (on: boolean) => `h-9 px-3 rounded-full text-xs font-bold tabular-nums press ${on ? "bg-sumi text-white" : "bg-ground text-ink-3"}`
  const row = "px-3.5 py-3 border-t border-rule first:border-t-0"
  return (
    <div>
      <Header>
        <p className="mt-1.5 text-xs leading-relaxed text-[#D6D3D1]">目当ての賞が出るまでの、平均の回数と金額がわかります。</p>
      </Header>

      <section className="px-4 pt-5">
        <Link href="/schedule" className="flex items-center gap-3 p-3.5 bg-white border-[1.5px] border-line rounded-lg press hover:text-shu-ink">
          <span aria-hidden="true" className="w-10 h-10 rounded-md bg-tag flex items-center justify-center flex-shrink-0">
            <svg width="20" height="20" fill="none" viewBox="0 0 24 24" stroke="#B8331F" strokeWidth={1.8} strokeLinecap="round">
              <rect x="4" y="5" width="16" height="15" rx="2" />
              <path d="M8 3v4M16 3v4M4 10h16" />
            </svg>
          </span>
          <span className="flex-1 min-w-0">
            <span className="block text-[13px] font-bold">発売スケジュールから、くじを選ぶ</span>
            <span className="block text-[11px] text-ink-2 mt-0.5">賞の一覧が入った状態で始まります。</span>
          </span>
          <span aria-hidden="true" className="text-shu-ink">→</span>
        </Link>

        <div className="mt-3 bg-white border-[1.5px] border-line rounded-lg">
          <div className={row}>
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[13px] font-bold">くじの総本数</span>
                <span className="block text-[11px] text-ink-2">箱に入っている全部の本数</span>
              </span>
              <Stepper label="くじの総本数" value={manualTotal} onChange={setManualTotal} min={1} max={300} />
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {totalPresets.map(n => (
                <button key={n} type="button" onClick={() => setManualTotal(String(n))} className={chip(manualTotal === String(n))}>{n}本</button>
              ))}
            </div>
          </div>
          <div className={row}>
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[13px] font-bold">目当ての賞の本数</span>
                <span className="block text-[11px] text-ink-2">狙う賞の合計</span>
              </span>
              <Stepper label="目当ての賞の本数" value={manualTarget} onChange={setManualTarget} min={1} max={50} />
            </div>
          </div>
          <div className={row}>
            <div className="flex items-center justify-between gap-3">
              <span>
                <span className="block text-[13px] font-bold">1回の値段</span>
                <span className="block text-[11px] text-ink-2">円で入れる</span>
              </span>
              <Stepper label="1回の値段" value={manualPrice} onChange={setManualPrice} min={1} max={9999} />
            </div>
            <div className="flex flex-wrap gap-1.5 mt-2">
              {pricePresets.map(p => (
                <button key={p} type="button" onClick={() => setManualPrice(String(p))} className={chip(manualPrice === String(p))}>{p}円</button>
              ))}
            </div>
          </div>
        </div>
      </section>

      <section aria-labelledby="result-h" className="px-4 pt-6">
        <h2 id="result-h" className="font-maru font-black text-xl mb-2.5">結果</h2>
        {manualLive ? (
          <>
            <ResultCard
              lead="目当ての賞が出るまで"
              expected={manualLive.expected}
              times={manualLive.times}
              detail={`総本数${manualLive.total}本・目当ての賞${manualLive.target}本・${manualLive.price}円 × ${formatTimes(manualLive.times, manualLive.times)}回`}
            />
            <ShopLinks title="一番くじ 景品" />
          </>
        ) : (
          <EmptyResult title="数を入れてください" hint="入れると、すぐに結果が出ます。" />
        )}
      </section>
    </div>
  )
}

function CalcContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const kujiId = searchParams.get("kuji_id")

  const [kuji, setKuji] = useState<Kuji | null>(null)
  const [prizes, setPrizes] = useState<PrizeWithInput[]>([])
  const [marketLoading, setMarketLoading] = useState(false)

  const [totalCountInput, setTotalCountInput] = useState("")

  useEffect(() => {
    if (!kujiId) return
    const fetchData = async () => {
      const { data: k } = await supabase.from("kuji").select("*").eq("id", kujiId).single()
      const { data: p } = await supabase.from("prizes").select("*").eq("kuji_id", kujiId).order("sort_order", { ascending: true })
      if (k) {
        setKuji(k)
        setTotalCountInput(String(k.total_count ?? 80))
      }
      if (p) {
        setPrizes(p.map((prize: Prize) => ({ ...prize, checked: false, remaining: String(prize.total) })))

        // 相場をリアルタイム取得（並列・非同期）
        setMarketLoading(true)
        fetch(`/api/market-price?kuji_id=${kujiId}`)
          .then(r => r.json())
          .then(({ prices }) => {
            if (!Array.isArray(prices)) return
            type PriceEntry = { id: number; stable_price: number | null; auction_min: number | null; auction_max: number | null }
            const priceMap: Record<number, PriceEntry> = {}
            for (const entry of prices as PriceEntry[]) priceMap[entry.id] = entry
            setPrizes(prev => prev.map(prize =>
              priceMap[prize.id] !== undefined
                ? {
                    ...prize,
                    market_price: priceMap[prize.id].stable_price,
                    auction_price_min: priceMap[prize.id].auction_min,
                    auction_price_max: priceMap[prize.id].auction_max,
                  }
                : prize
            ))
          })
          .catch(() => {})
          .finally(() => setMarketLoading(false))
      }
    }
    fetchData()
  }, [kujiId])

  // 選んだときだけ「注目」を数える（くじページで画像を開いたときと同じ記録・同じ24時間の間隔）
  const toggleCheck = (id: number) => setPrizes(prev => prev.map(p => {
    if (p.id !== id) return p
    if (!p.checked) trackInterest(id)
    return { ...p, checked: !p.checked }
  }))
  const updateRemaining = (id: number, value: string) => setPrizes(prev => prev.map(p => p.id === id ? { ...p, remaining: value } : p))

  // 総本数(ロットの全本数)。kuji.total_countを初期値とし、ユーザーが上書きできる。
  // 以前は賞ごとの残数(=種類数がデフォルト)を合計した値を代用しており、
  // 種類数と本数の混同が期待値の分母を歪めていた。
  const totalRemaining = useMemo(() => {
    const v = parseInt(totalCountInput)
    return isNaN(v) ? 0 : v
  }, [totalCountInput])

  const liveResult = useMemo(() => {
    if (!kuji) return null
    const checked = prizes.filter(p => p.checked)
    if (checked.length === 0) return null
    const targetCount = checked.reduce((sum, p) => { const v = parseInt(p.remaining); return sum + (isNaN(v) ? p.total : v) }, 0)
    if (targetCount === 0 || totalRemaining === 0) return null
    // 平均回数は丸めずに使う（例: 80本中1本なら40.5回）。丸めると記事・くじページの数字とずれるため。
    const times = expectedDraws(totalRemaining, targetCount)
    const expected = Math.round(times * kuji.price)
    return { expected, times, targetCount, gradeStr: checked.map(p => p.grade).join("・") }
  }, [prizes, kuji, totalRemaining])

  // くじを読み込んでいる間
  if (kujiId && !kuji) {
    return (
      <div>
        <Header back={() => router.back()}>
          <p className="mt-3 text-xs text-[#D6D3D1]">くじを読み込んでいます…</p>
        </Header>
      </div>
    )
  }

  // ----- くじを選んでいるとき -----
  if (kujiId && kuji) {
    const selectedCount = prizes.filter(p => p.checked).length
    // 未発売のくじには二次流通が存在しないため、相場データを表示しない
    const isReleased = kuji.release_at <= todayJst()
    const measured = kuji.total_count_source === 'measured'
    return (
      <div>
        <Header back={() => router.back()}>
          <div className="flex items-center gap-3 mt-3.5">
            <span className="w-11 h-11 flex-shrink-0 rounded-md overflow-hidden bg-sumi-2">
              {kuji.image_url && <Image src={kuji.image_url} alt="" width={44} height={44} className="w-full h-full object-cover" unoptimized />}
            </span>
            <span className="min-w-0">
              <span className="block text-[15px] font-bold leading-snug">{kuji.title}</span>
              <span className="block text-xs text-[#BDB5AF] tabular-nums">1回{kuji.price.toLocaleString()}円・{jaMonthDay(kuji.release_at)}発売</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 mt-3.5 pl-3.5 pr-2 py-2 rounded-lg bg-sumi-2">
            <span className="text-[13px] font-bold">
              総本数
              <span className="ml-1.5 text-[11px] font-normal text-[#BDB5AF]">{measured ? '実測' : '仮定'}</span>
            </span>
            <span className="flex items-center gap-1">
              <Stepper label="総本数" value={totalCountInput} onChange={setTotalCountInput} min={1} max={200} dark />
              <span className="text-xs text-[#BDB5AF]">本</span>
            </span>
          </div>
          <p className="mt-2 text-[11px] leading-relaxed text-[#BDB5AF]">
            {measured ? (
              <>ロットの出品にもとづく、実測の本数です。<br />店頭と違うときは、書き換えてください。</>
            ) : (
              <>総本数は公表されていないので、{kuji.total_count ?? 80}本と仮定しています。<br />店頭の半券表で分かれば、書き換えてください。</>
            )}
          </p>
        </Header>

        <section aria-labelledby="pick-h" className="px-4 pt-5">
          <div className="flex items-baseline justify-between mb-2.5">
            <h2 id="pick-h" className="font-maru font-black text-xl">狙いの賞を選ぶ</h2>
            <span className="text-xs text-ink-2">{selectedCount > 0 ? `${selectedCount}賞を選んでいます` : "押して選ぶ"}</span>
          </div>
          <div className="bg-white border-[1.5px] border-line rounded-lg overflow-hidden">
            <div className="flex justify-between px-3 pt-2.5 pb-2 text-xs text-ink-2">
              <span>賞</span>
              <span className="pr-8">残りの本数</span>
            </div>
            {prizes.map(prize => (
              <div key={prize.id} className={`flex items-center gap-2 pl-3 pr-2 py-1.5 border-t border-rule transition-colors ${prize.checked ? "bg-shu-bg" : ""}`}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={prize.checked}
                  onClick={() => toggleCheck(prize.id)}
                  className="flex-1 min-w-0 min-h-11 flex items-center gap-2.5 text-left"
                >
                  <span
                    aria-hidden="true"
                    className={`w-5 h-5 flex-shrink-0 rounded-full border-2 flex items-center justify-center text-[12px] font-black transition-colors ${prize.checked ? "bg-shu-fill border-shu-fill text-white" : "bg-white border-[#C9C2BB]"}`}
                  >
                    {prize.checked ? "✓" : ""}
                  </span>
                  <GradeTag grade={prize.grade} />
                  <span className="flex-1 min-w-0 text-[13px] font-bold truncate">{prize.name}</span>
                </button>
                <Stepper label={`${prize.grade}の残りの本数`} value={prize.remaining} onChange={v => updateRemaining(prize.id, v)} min={0} max={totalRemaining || 200} />
              </div>
            ))}
            <p className="border-t border-rule px-3 pt-2.5 pb-3 text-[11px] leading-relaxed text-ink-2">
              店頭で残りの本数を確かめて、各賞の数を直してください。<br />
              初めの数は、賞の種類の数です。
            </p>
          </div>
        </section>

        <section aria-labelledby="result-h" className="px-4 pt-6">
          <h2 id="result-h" className="font-maru font-black text-xl mb-2.5">結果</h2>
          {liveResult ? (
            <>
              <ResultCard
                lead={`${liveResult.gradeStr}${liveResult.gradeStr.includes("・") ? "のどれかが出るまで" : "が出るまで"}`}
                expected={liveResult.expected}
                times={liveResult.times}
                detail={`総本数${totalRemaining}本・${liveResult.gradeStr}の残り${liveResult.targetCount}本・${kuji.price}円 × ${formatTimes(liveResult.times, liveResult.times)}回`}
              >
                <ShareResultButton
                  kujiId={kuji.id}
                  kujiTitle={kuji.title}
                  targetGrade={liveResult.gradeStr}
                  expected={liveResult.expected}
                />
              </ResultCard>
              {isReleased && (
                <MarketPrices prizes={prizes.filter(p => p.checked)} loading={marketLoading} kujiTitle={kuji.title} />
              )}
              <ShopLinks title={kuji.title} />
            </>
          ) : (
            <EmptyResult title="狙いの賞を選んでください" hint="選ぶと、平均の回数と金額がすぐに出ます。" />
          )}
        </section>
      </div>
    )
  }

  return <ManualCalc />
}

// サーバーでは useSearchParams の値が分からないため、CalcContent はブラウザで描く。
// その間（と、Google などのクローラー向けの HTML）は、数字だけで計算する画面を出しておく。
export default function CalcClient() {
  return (
    <Suspense fallback={<ManualCalc />}>
      <CalcContent />
    </Suspense>
  )
}
