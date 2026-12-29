// 毎晩の落札の相場の取得を、GitHub Actions から動かす（2026-12-30）。中身は app/lib/updatePrices.ts。
// 1件ずつ、2秒空けて取りに行く（Vercel から5件同時に取りに行くと、約50賞で弾かれていたため）。
// ヤフオクに取りに行けないことが続いて途中でやめた夜は、失敗で終える（GitHub からオーナーにメールが届く）。
// 閲覧数の毎日の記録は書かない（Vercel の /api/cron/snapshot-views が毎日22時台に書く）。
//
// 使い方: npx tsx scripts/update-prices.mts
import { createClient } from '@supabase/supabase-js'
import { runUpdatePrices } from '../app/lib/updatePrices'

const url = process.env.SUPABASE_URL ?? process.env.NEXT_PUBLIC_SUPABASE_URL ?? 'https://jydztbogaxevxjsdjohy.supabase.co'
const key = process.env.SUPABASE_SERVICE_ROLE_KEY
if (!key) throw new Error('SUPABASE_SERVICE_ROLE_KEY がありません')

const result = await runUpdatePrices(createClient(url, key), { concurrency: 1, gapMs: 2000, where: 'github-actions', snapshotViews: false })
console.log(JSON.stringify(result, null, 1))

if (result.yahoo.stopped) {
  console.error('ヤフオクに取りに行けないことが続いたので、途中でやめました')
  process.exit(1)
}
