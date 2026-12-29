// ヤフオクの落札の取得を、GitHub Actions から試す（2026-12-30、読むだけ）。
// 毎晩の取得（app/api/cron/update-prices）が Vercel で約50賞ごとに止まるため、Actions に移す前に、
// Actions から1件ずつ間を空けて取りに行き、弾かれないかを確かめる。
// 賞の相場は書かない。結果のまとめだけを cron_runs に1行残す（job = 'yahoo-probe'）。
//
// 使い方: npx tsx scripts/yahoo-probe.mts [--limit 件数] [--happy-limit 件数] [--gap ミリ秒] [--dry]
//   --dry … cron_runs に書かない（手元で試すとき）
import {
  buildHappyKeywords, buildKeywords, extractItemName, happyKujiWords, isRelevant,
  isSingleHappyListing, isSingleItemListing, type SiblingPrize,
} from '../app/lib/priceMatch'
import { happyItemName } from '../app/lib/searchKeyword'

const SUPABASE_URL = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://jydztbogaxevxjsdjohy.supabase.co'
const KEY = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!KEY) throw new Error('SUPABASE_SERVICE_ROLE_KEY がありません')
const H = { apikey: KEY, Authorization: `Bearer ${KEY}` }

const args = process.argv.slice(2)
const argOf = (name: string, def: number) => { const i = args.indexOf(name); return i >= 0 ? Number(args[i + 1]) : def }
const LIMIT = argOf('--limit', 150)  // 一番くじの賞の数（発売30日以内）。毎晩の取得の量に近づける
const HAPPY_LIMIT = argOf('--happy-limit', 1000) // Happyくじの賞の数（発売30日以内）
const GAP_MS = argOf('--gap', 2000)  // リクエストの間（1件ずつ）
const DRY = args.includes('--dry')
const PRICE_MIN = 500
const PRICE_MAX = 200_000
const TIMEOUT_MS = 10_000
const STOP_AFTER_ERRORS = 10 // 毎晩の取得と同じ。続けて取りに行けなければ、そこでやめる

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms))
const median = (v: number[]) => { const s = [...v].sort((a, b) => a - b), m = Math.floor(s.length / 2); return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2) }
const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)
const todayStr = new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10)

async function rest<T>(path: string): Promise<T> {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { headers: H })
  if (!res.ok) throw new Error(`${path.split('?')[0]}: HTTP ${res.status}`)
  return res.json() as Promise<T>
}

// ── ヤフオク（update-prices の fetchAuctionMedian と同じ取り方） ──
const run = {
  startedAt: Date.now(), requests: 0, ok: 0, noMatch: 0, errors: {} as Record<string, number>,
  consecutiveErrors: 0, stopped: false, stoppedAt: null as null | { requests: number; elapsedMs: number },
  errorSamples: [] as { n: number; ms: number; reason: string; detail?: string }[],
  latencies: [] as number[],
}
type Result = { kind: 'ok'; price: number } | { kind: 'no_match' } | { kind: 'error' }

function recordError(reason: string, detail?: string): Result {
  run.errors[reason] = (run.errors[reason] ?? 0) + 1
  run.consecutiveErrors++
  const ms = Date.now() - run.startedAt
  if (run.errorSamples.length < 5) run.errorSamples.push({ n: run.requests, ms, reason, ...(detail ? { detail } : {}) })
  if (run.consecutiveErrors >= STOP_AFTER_ERRORS && !run.stopped) { run.stopped = true; run.stoppedAt = { requests: run.requests, elapsedMs: ms } }
  return { kind: 'error' }
}

async function fetchMedian(keyword: string, accept: (title: string) => boolean): Promise<Result> {
  if (run.requests > 0) await sleep(GAP_MS)
  run.requests++
  const t0 = Date.now()
  try {
    const params = new URLSearchParams({ p: keyword, n: '20', s1: 'end', o1: 'd' })
    const res = await fetch(`https://auctions.yahoo.co.jp/closedsearch/closedsearch?${params}`, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
        'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    if (!res.ok) {
      const retryAfter = res.headers.get('retry-after')
      return recordError(`http_${res.status}`, retryAfter ? `retry-after ${retryAfter}` : undefined)
    }
    const html = await res.text()
    run.latencies.push(Date.now() - t0)
    const m = html.match(/<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/)
    if (!m) return recordError('no_next_data', `title=${html.match(/<title[^>]*>([^<]*)<\/title>/)?.[1]?.trim().slice(0, 80) ?? ''} len=${html.length}`)
    const items: { price?: number; title?: string }[] = JSON.parse(m[1])?.props?.pageProps?.initialState?.search?.items?.listing?.items ?? []
    run.consecutiveErrors = 0
    const prices = items
      .filter(i => i.price && PRICE_MIN <= i.price && i.price <= PRICE_MAX && isRelevant(keyword, i.title ?? '') && accept(i.title ?? ''))
      .map(i => i.price!)
    if (!prices.length) { run.noMatch++; return { kind: 'no_match' } }
    run.ok++
    return { kind: 'ok', price: median(prices) }
  } catch (e) {
    const name = e instanceof Error ? e.name : ''
    const isTimeout = name === 'TimeoutError' || name === 'AbortError'
    return recordError(isTimeout ? 'timeout' : 'exception', isTimeout ? undefined : (e instanceof Error ? e.message : String(e)).slice(0, 80))
  }
}

async function tryKeywords(keywords: string[], accept: (title: string) => boolean): Promise<'ok' | 'no_match' | 'error'> {
  let failed = false
  for (const kw of keywords) {
    if (run.stopped) return 'error'
    const r = await fetchMedian(kw, accept)
    if (r.kind === 'ok') return 'ok'
    if (r.kind === 'error') failed = true
  }
  return failed ? 'error' : 'no_match'
}

// ── 対象：発売30日以内の一番くじの賞（新しい順に LIMIT 件）と、Happyくじの賞 ──
const from = addDays(todayStr, -30)
type Kuji = { id: number; title: string; release_at: string }
type Prize = { id: number; kuji_id: number; name: string; grade: string | null }
const kuji = await rest<Kuji[]>(`kuji?select=id,title,release_at&is_active=eq.true&release_at=gte.${from}&release_at=lte.${todayStr}&order=release_at.desc`)
const prizes = kuji.length
  ? await rest<Prize[]>(`prizes?select=id,kuji_id,name,grade&kuji_id=in.(${kuji.map(k => k.id).join(',')})&order=id`)
  : []
const kujiById = new Map(kuji.map(k => [k.id, k]))
const order = new Map(kuji.map((k, i) => [k.id, i]))
const targets = [...prizes].sort((a, b) => (order.get(a.kuji_id)! - order.get(b.kuji_id)!) || a.id - b.id).slice(0, LIMIT)
const siblings = new Map<number, SiblingPrize[]>()
for (const p of prizes) {
  const list = siblings.get(p.kuji_id) ?? []
  list.push({ grade: p.grade ?? '', itemName: extractItemName(p.name) })
  siblings.set(p.kuji_id, list)
}

type HKuji = { id: number; title: string; series: string | null }
type HPrize = { id: number; other_kuji_id: number; name: string; grade: string }
const hKuji = await rest<HKuji[]>(`other_kuji?select=id,title,series&brand=eq.happy&release_at=gte.${from}&release_at=lte.${todayStr}`)
const hPrizes = hKuji.length
  ? (await rest<HPrize[]>(`other_prizes?select=id,other_kuji_id,name,grade&other_kuji_id=in.(${hKuji.map(k => k.id).join(',')})&order=id`)).slice(0, HAPPY_LIMIT)
  : []
const hKujiById = new Map(hKuji.map(k => [k.id, k]))

console.log(`対象：一番くじ ${targets.length}賞（${kuji.length}本から）・Happyくじ ${hPrizes.length}賞。間 ${GAP_MS}ms、1件ずつ`)

const outcome = { ichiban: { ok: 0, no_match: 0, error: 0 }, happy: { ok: 0, no_match: 0, error: 0 } }
for (const p of targets) {
  const k = kujiById.get(p.kuji_id)!
  const grade = p.grade ?? ''
  const itemName = extractItemName(p.name)
  const ctx = { siblings: siblings.get(p.kuji_id) ?? [], kujiTitle: k.title }
  outcome.ichiban[await tryKeywords(buildKeywords(p.name, k.title, grade), t => isSingleItemListing(t, grade, itemName, ctx))]++
  if (run.stopped) break
}
for (const p of run.stopped ? [] : hPrizes) {
  const k = hKujiById.get(p.other_kuji_id)!
  const words = happyKujiWords(k.title, k.series)
  const itemName = happyItemName(p.name)
  outcome.happy[await tryKeywords(buildHappyKeywords(p.name, k.title, p.grade), t => isSingleHappyListing(t, p.grade, itemName, words))]++
  if (run.stopped) break
}

const lat = [...run.latencies].sort((a, b) => a - b)
const summary = {
  where: process.env.GITHUB_ACTIONS ? 'github-actions' : 'local',
  date: todayStr,
  gapMs: GAP_MS,
  prizes: { ichiban: targets.length, happy: hPrizes.length },
  outcome,
  durationMs: Date.now() - run.startedAt,
  latencyMs: lat.length ? { median: lat[Math.floor(lat.length / 2)], max: lat[lat.length - 1] } : null,
  yahoo: { requests: run.requests, ok: run.ok, noMatch: run.noMatch, errors: run.errors, stopped: run.stopped, stoppedAt: run.stoppedAt, errorSamples: run.errorSamples },
}
console.log(JSON.stringify(summary, null, 1))

if (!DRY) {
  const res = await fetch(`${SUPABASE_URL}/rest/v1/cron_runs`, {
    method: 'POST',
    headers: { ...H, 'Content-Type': 'application/json', Prefer: 'return=minimal' },
    body: JSON.stringify({ job: 'yahoo-probe', summary }),
  })
  console.log(res.ok ? 'cron_runs に残しました' : `cron_runs に書けませんでした: HTTP ${res.status} ${await res.text()}`)
}
