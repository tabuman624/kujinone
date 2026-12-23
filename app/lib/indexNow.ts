// IndexNow（Bing など）に、増えた・変わったページの URL を知らせる（2026-12-24）。
// Bing は自然検索の約1割（GA4、11/2〜12/20 で 460 回）で、ChatGPT などの検索にも使われていると言われる。
// 一番くじは発売前から「作品名 一番くじ」で探されるので、新しいくじを登録した日に知らせて、早く載せてもらう。
// 鍵は public/<INDEXNOW_KEY>.txt に置く（IndexNow の決まり。鍵は公開してよいもの）。
// 呼び出し元は app/api/cron/revalidate-changed（毎日0時台と、スクレイピングの直後）。
// 失敗しても、ほかの処理は止めない（結果を返すだけ）。
export const INDEXNOW_KEY = '3db99b237ffa50026b3be5940a971dc5'
const HOST = 'kujinone.com'
const MAX_URLS = 1000 // 1回で送れるのは1万件まで。1日に変わるページは数十件

export async function submitIndexNow(paths: string[]): Promise<{ submitted: number; status: number | null; error: string | null }> {
  const urlList = [...new Set(paths)].slice(0, MAX_URLS).map(p => `https://${HOST}${p}`)
  if (urlList.length === 0) return { submitted: 0, status: null, error: null }
  try {
    const res = await fetch('https://api.indexnow.org/indexnow', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json; charset=utf-8' },
      body: JSON.stringify({ host: HOST, key: INDEXNOW_KEY, keyLocation: `https://${HOST}/${INDEXNOW_KEY}.txt`, urlList }),
      signal: AbortSignal.timeout(10_000),
    })
    // 200（受け付けた）か 202（受け付けた。鍵の確認はこれから）なら成功
    const error = res.ok ? null : (await res.text().catch(() => '')).slice(0, 200) || `HTTP ${res.status}`
    return { submitted: urlList.length, status: res.status, error }
  } catch (e) {
    return { submitted: 0, status: null, error: e instanceof Error ? e.message : String(e) }
  }
}
