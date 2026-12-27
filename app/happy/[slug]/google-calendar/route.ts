import { googleCalendarEventUrl } from '../../../lib/ics'
import { findHappyKuji, toCalendarKuji } from '../../../lib/otherKuji'

// 「カレンダーに追加」の Google を押したときに、Google カレンダーの予定作成画面へ移す（2026-12-27）。
// 一番くじの /kuji/[id]/google-calendar と同じ。押されたときだけ動く。
export async function GET(_req: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params
  if (!/^[a-z0-9-]+$/.test(slug)) return new Response('Not Found', { status: 404 })
  const kuji = await findHappyKuji(slug)
  if (!kuji?.release_at) return new Response('Not Found', { status: 404 })
  return Response.redirect(googleCalendarEventUrl(toCalendarKuji({ ...kuji, release_at: kuji.release_at })), 302)
}
