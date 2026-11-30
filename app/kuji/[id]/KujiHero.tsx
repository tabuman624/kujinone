import Image from 'next/image'
import Link from 'next/link'
import { CalendarLink } from '../../components/CalendarLink'
import { kujiGoogleHref, kujiIcsHref } from '../../lib/ics'
import { jaFullDate, weekdayLabel } from '../../lib/jst'
import { daysBetween } from './kujiData'

// くじページのいちばん上（墨色の帯）。2026-12 の作り直し（キャンバス「くじページの新しい形」の案3）。
// 画像 → 名前 → 発売日・1回の値段 → 買える店（1行）。発売前はカレンダーに追加するボタンも出す。
// 見出し（h1）の文字は今までと同じ「一番くじ ○○」のまま（検索のため）。見た目だけ「一番くじ」を小さくする。
export default function KujiHero({
  kuji,
  stores,
  isReleased,
  today,
}: {
  kuji: {
    id: number
    title: string
    price: number
    release_at: string | null
    banner_url: string | null
    image_url: string | null
    total_count: number | null
    total_count_source: string | null
  }
  stores: string[]
  isReleased: boolean
  today: string
}) {
  const image = kuji.banner_url || kuji.image_url
  const split = kuji.title.match(/^(一番くじ)\s+(.+)$/)
  const daysLeft = !isReleased && kuji.release_at ? daysBetween(today, kuji.release_at) : null

  return (
    <header className="bg-sumi text-white px-4 pt-3 pb-5">
      <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF] mb-2.5 overflow-x-auto whitespace-nowrap">
        <Link href="/" className="hover:text-white">ホーム</Link>
        <span aria-hidden="true">›</span>
        <Link href="/schedule" className="hover:text-white">発売スケジュール</Link>
        <span aria-hidden="true">›</span>
        <span className="truncate text-[#D6D3D1]">{kuji.title}</span>
      </nav>

      {image && (
        <div className="rounded-md overflow-hidden bg-sumi-2">
          <Image
            src={image}
            alt={kuji.title}
            width={600}
            height={400}
            className="w-full h-[180px] object-contain"
            sizes="(max-width: 768px) 100vw, 640px"
            priority
            unoptimized
          />
        </div>
      )}

      <h1 className="mt-3.5">
        {split ? (
          <>
            <span className="block text-xs font-normal text-[#BDB5AF]">{split[1]} </span>
            <span className="block mt-0.5 font-maru font-black text-[26px] leading-tight">{split[2]}</span>
          </>
        ) : (
          <span className="block font-maru font-black text-2xl leading-tight">{kuji.title}</span>
        )}
      </h1>

      <div className="flex flex-wrap gap-x-5 gap-y-2 mt-2.5">
        {/* 年も書く。「作品名 一番くじ 2026」のように年を入れた検索が多いため（2026-11-15） */}
        {kuji.release_at && (
          <div>
            <div className="text-[11px] text-[#BDB5AF]">発売</div>
            <div className="text-[15px] font-bold">
              {jaFullDate(kuji.release_at)}（{weekdayLabel(kuji.release_at)}）
              {daysLeft != null && daysLeft > 0 && (
                <span className="ml-1.5 align-[2px] text-[11px] font-bold bg-shu-fill px-1.5 py-px rounded-[3px]">あと{daysLeft}日</span>
              )}
            </div>
          </div>
        )}
        <div>
          <div className="text-[11px] text-[#BDB5AF]">1回</div>
          <div className="text-[15px] font-bold">{kuji.price.toLocaleString()}円</div>
        </div>
        {/* 総本数はほぼ全件が仮置きの80本なので、実際に確認できた場合だけ出す */}
        {kuji.total_count != null && kuji.total_count > 0 && kuji.total_count_source === 'measured' && (
          <div>
            <div className="text-[11px] text-[#BDB5AF]">総本数</div>
            <div className="text-[15px] font-bold">{kuji.total_count}本</div>
          </div>
        )}
      </div>

      {stores.length > 0 && (
        <p className="mt-2 text-xs text-[#E7E5E4] truncate">
          <span className="text-[#BDB5AF] mr-2">買える店</span>
          {stores.slice(0, 3).join('、')}
          {stores.length > 3 ? ' ほか' : ''}
        </p>
      )}

      {/* 発売前のくじは、発売日をカレンダーに入れられるようにする（予定のメモにこのページへのリンクが入る） */}
      {!isReleased && kuji.release_at && (
        <div className="flex items-center gap-2 mt-3">
          <span className="text-[11px] text-[#BDB5AF] flex-shrink-0">発売日をカレンダーに</span>
          <CalendarLink
            href={kujiGoogleHref(kuji.id)}
            label="カレンダー_くじ_Google"
            className="flex-1 flex items-center justify-center h-10 border-[1.5px] border-[#57534E] rounded-md text-[13px] font-bold text-white hover:border-white"
            newTab
          >
            Google
          </CalendarLink>
          <CalendarLink
            href={kujiIcsHref(kuji.id)}
            label="カレンダー_くじ_iPhone"
            className="flex-1 flex items-center justify-center h-10 border-[1.5px] border-[#57534E] rounded-md text-[13px] font-bold text-white hover:border-white"
          >
            iPhone・Mac
          </CalendarLink>
        </div>
      )}
    </header>
  )
}
