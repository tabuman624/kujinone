import { NextResponse } from 'next/server'
import { createClient } from '@supabase/supabase-js'
import { todayJst } from '../../../lib/jst'
import { snapshotKujiViews } from '../../../lib/updatePrices'

// 閲覧数の毎日の記録（kuji_views_daily）を書く。毎日22時台（vercel.json）。
// 2026-12-30 まで、毎晩の相場の取得（update-prices）の最後に書いていた。相場の取得は GitHub Actions に移して
// 動く時間がずれるようになったので、記録だけは前と同じ時間に、ここで書く（日付で引いているため）。
export async function GET(req: Request) {
  const cronSecret = process.env.CRON_SECRET
  if (cronSecret) {
    const auth = req.headers.get('authorization')
    if (auth !== `Bearer ${cronSecret}`) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }
  }

  const supabase = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SERVICE_ROLE_KEY!)
  const date = todayJst()
  return NextResponse.json({ date, ...(await snapshotKujiViews(supabase, date)) })
}
