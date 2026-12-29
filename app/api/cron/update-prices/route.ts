import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { runUpdatePrices } from '../../../lib/updatePrices'

// 毎晩の落札の相場の取得は、2026-12-30 から GitHub Actions で動かしている（.github/workflows/update-prices.yml）。
// Vercel の Cron から5件同時に取りに行くと、毎晩約50賞でヤフオクに弾かれて止まっていたため。
// このルートは、手動で動かすとき・Actions が使えないときの予備として残す（vercel.json の crons からは外した）。
// 中身は app/lib/updatePrices.ts。ここでは前と同じ速さ（5件同時・間なし）で動かす。
export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const auth = req.headers.get('authorization')
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  // 閲覧数の記録は snapshot-views の Cron と同じ日付なら重ならない（upsert で同じ日は無視）
  return NextResponse.json(await runUpdatePrices(supabase, { concurrency: 5, gapMs: 0, where: 'vercel', snapshotViews: true }))
}
