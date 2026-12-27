import { buildCalendar, icsResponse } from '../../../lib/ics'
import { findHappyKuji, toCalendarKuji, HAPPY_LABEL } from '../../../lib/otherKuji'

// Happyくじのページの「カレンダーに追加（iPhone）」から開く、そのくじの発売日だけの予定（2026-12-27）。
// 一番くじの /kuji/[id]/calendar.ics と同じ。押されたときだけ動く（ISRの再生成はしない）。
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9-]+$/.test(slug)) return new Response('Not Found', { status: 404 })
  const kuji = await findHappyKuji(slug)
  if (!kuji?.release_at) return new Response('Not Found', { status: 404 })
  return icsResponse(buildCalendar([toCalendarKuji({ ...kuji, release_at: kuji.release_at })], `${HAPPY_LABEL} 発売日`), `happy-${slug}.ics`)
}
