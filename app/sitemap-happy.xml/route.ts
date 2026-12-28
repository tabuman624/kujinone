import { supabase } from '../lib/supabase'
import { buildUrlsetXml, xmlResponse } from '../lib/sitemapXml'
import { HAPPY_BRAND, freshAuction, isIndexable } from '../lib/otherKuji'
import { todayJst } from '../lib/jst'

// Happyくじのくじページ（/happy/[slug]、2026-12-27）。noindex にしているページ（isIndexable が false）は載せない。
// 再生成を1日1回に抑える理由は sitemap-ip.xml と同じ。更新は /api/cron/revalidate-changed が行う。
export const revalidate = 86400

const BASE = 'https://kujinone.com'

export async function GET() {
  // 失敗を握りつぶさない（空のサイトマップを出して、ページが検索から外れないように）
  // 賞はくじの下に入れて取る（賞の表を直接読むと、1回で読める1,000行を超えて切れるため。賞は 12/27 で 1,049 行）
  const { data: kuji, error } = await supabase
    .from('other_kuji')
    .select('id, slug, release_at, updated_at, other_prizes(auction_price, auction_price_updated_at)')
    .eq('brand', HAPPY_BRAND)
  if (error) throw new Error(`sitemap-happy: other_kuji取得に失敗しました: ${error.message}`)

  const today = todayJst()
  const entries = (kuji ?? [])
    .filter(k => {
      const prizes = k.other_prizes ?? []
      return isIndexable(k, { hasPrizes: prizes.length > 0, hasPrice: prizes.some(p => freshAuction(p, today) != null) }, today)
    })
    .map(k => ({
      url: `${BASE}/happy/${k.slug}`,
      // くじの行の更新と、賞の相場を取った日の新しい方（sitemap-kuji.xml と同じ、2026-12-28）
      lastModified: new Date(Math.max(
        Date.parse(k.updated_at as string),
        ...(k.other_prizes ?? []).map(p => (p.auction_price_updated_at ? Date.parse(p.auction_price_updated_at) : 0)),
      )),
      changeFrequency: 'weekly' as const,
      priority: 0.6,
    }))

  return xmlResponse(buildUrlsetXml(entries))
}
