import { supabase } from '../lib/supabase'
import { buildUrlsetXml, xmlResponse } from '../lib/sitemapXml'
import { todayJst } from '../lib/jst'

// Vercelは再生成のたびに（内容が同じでも）ISR Writeを計上するため、再生成は1日1回に抑える。
// 日付の切り替わり後の更新は /api/cron/revalidate-changed（毎日0時台）が行う。
export const revalidate = 86400

const BASE = 'https://kujinone.com'

export async function GET() {
  const { data: kujiList, error } = await supabase
    .from('kuji')
    .select('id, updated_at, release_at')
    .eq('is_active', true)
    .order('id', { ascending: true })
  if (error) throw new Error(`sitemap-kuji: kuji取得に失敗しました: ${error.message}`)

  // 発売済みで賞品が0件のくじページは noindex にしている（app/kuji/[id]/page.tsx の generateMetadata）ので、
  // sitemap にも載せない。発売前のくじは賞品が0件でも載せる（ラインナップの発表前から検索されるため、2026-11-15）。
  // prizes は1000行を超えるので id 順に区切って取る。
  // lastmod は、くじの行の更新と、賞の相場を取った日の新しい方（2026-12-28）。
  // くじの行（updated_at）は公式の情報が変わったときしか動かないので、毎月相場を取り直している古いくじのページも
  // 3〜5月のままに見えていた。ページには相場と「M/D時点」が出るので、相場を取った日もページの更新に数える。
  const kujiWithPrizes = new Set<number>()
  const latestPriceAt = new Map<number, number>()
  for (let from = 0; ; from += 1000) {
    const { data, error: prizesError } = await supabase
      .from('prizes')
      .select('kuji_id, market_price_updated_at, auction_price_updated_at')
      .order('id', { ascending: true })
      .range(from, from + 999)
    if (prizesError) throw new Error(`sitemap-kuji: prizes取得に失敗しました: ${prizesError.message}`)
    for (const p of data ?? []) {
      const kujiId = p.kuji_id as number
      kujiWithPrizes.add(kujiId)
      for (const s of [p.market_price_updated_at, p.auction_price_updated_at] as (string | null)[]) {
        const t = s ? Date.parse(s) : NaN
        if (!Number.isNaN(t) && t > (latestPriceAt.get(kujiId) ?? 0)) latestPriceAt.set(kujiId, t)
      }
    }
    if (!data || data.length < 1000) break
  }
  const lastModifiedOf = (k: { id: number; updated_at: string | null }): Date | undefined => {
    const times = [k.updated_at ? Date.parse(k.updated_at) : NaN, latestPriceAt.get(k.id) ?? NaN].filter(t => !Number.isNaN(t))
    return times.length ? new Date(Math.max(...times)) : undefined
  }

  // 発売済みかどうかはページと同じ判定（日本時間の日付）。発売日が未定のくじは発売前として扱う
  const today = todayJst()
  const isReleased = (k: { release_at: string | null }) => !!k.release_at && k.release_at <= today

  const entries = (kujiList ?? []).filter(k => kujiWithPrizes.has(k.id) || !isReleased(k)).map(k => ({
    url: `${BASE}/kuji/${k.id}`,
    lastModified: lastModifiedOf(k),
    changeFrequency: 'weekly' as const,
    priority: 0.9,
  }))

  return xmlResponse(buildUrlsetXml(entries))
}
