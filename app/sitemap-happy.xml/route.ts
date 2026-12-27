import { supabase } from '../lib/supabase'
import { buildUrlsetXml, xmlResponse } from '../lib/sitemapXml'
import { HAPPY_BRAND, freshAuction, isIndexable } from '../lib/otherKuji'
import { todayJst } from '../lib/jst'

// Happyくじのくじページ（/happy/[slug]、2026-12-27）。noindex にしているページ（発売から1年を超え、相場も無い）は載せない。
// 再生成を1日1回に抑える理由は sitemap-ip.xml と同じ。更新は /api/cron/revalidate-changed が行う。
export const revalidate = 86400

const BASE = 'https://kujinone.com'

export async function GET() {
  // 失敗を握りつぶさない（空のサイトマップを出して、ページが検索から外れないように）
  const [{ data: kuji, error }, { data: prizes, error: pErr }] = await Promise.all([
    supabase.from('other_kuji').select('id, slug, release_at, updated_at').eq('brand', HAPPY_BRAND),
    supabase.from('other_prizes').select('other_kuji_id, auction_price, auction_price_updated_at').not('auction_price', 'is', null),
  ])
  if (error) throw new Error(`sitemap-happy: other_kuji取得に失敗しました: ${error.message}`)
  if (pErr) throw new Error(`sitemap-happy: other_prizes取得に失敗しました: ${pErr.message}`)

  const today = todayJst()
  const priced = new Set((prizes ?? []).filter(p => freshAuction(p, today) != null).map(p => p.other_kuji_id as number))
  const entries = (kuji ?? [])
    .filter(k => isIndexable(k, priced.has(k.id as number), today))
    .map(k => ({
      url: `${BASE}/happy/${k.slug}`,
      lastModified: k.updated_at as string,
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }))

  return xmlResponse(buildUrlsetXml(entries))
}
