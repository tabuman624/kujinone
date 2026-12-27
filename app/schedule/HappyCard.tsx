import Image from 'next/image'
import Link from 'next/link'
import { HAPPY_LABEL, storeFilterKeysOther, storeLabel, type OtherKuji } from '../lib/otherKuji'
import { MAX_STORE_CHIPS } from './stores'
import { AddToCalendar } from '../components/CalendarLink'
import { happyGoogleHref, happyIcsHref } from '../lib/ics'

// 発売スケジュールの「Happyくじ」の枠のカード（2026-12-27、app/lib/otherKuji.ts）。
// 一番くじのカード（KujiCard）と同じ形。画像は一番くじと同じく公式のサーバーからそのまま表示し、無いときは「Happyくじ」の文字を置く。
// kcard と data-stores は、店の絞り込み（ScheduleControls）を一番くじのカードと同じように効かせるため。
// calendar: 発売前の一覧では、一番くじのカードと同じく右端に「カレンダーに追加」のボタンを置く（2026-12-27）。
export default function HappyCard({ kuji, calendar = false }: { kuji: OtherKuji; calendar?: boolean }) {
  const labels = kuji.stores.map(storeLabel)
  return (
    <div
      className="kcard flex bg-white border border-stone-200 rounded-xl hover:border-shu transition-colors"
      data-stores={storeFilterKeysOther(kuji.stores).join(' ')}
    >
      <Link href={`/happy/${kuji.slug}`} className="flex-1 min-w-0 flex gap-3 p-3 press">
        {kuji.image_url ? (
          <div className="w-[104px] flex-shrink-0 rounded-lg overflow-hidden bg-[#EEF3FA]" style={{ aspectRatio: '3 / 2' }}>
            <Image src={kuji.image_url} alt={kuji.title} width={208} height={139} className="w-full h-full object-cover" loading="lazy" unoptimized />
          </div>
        ) : (
          <div
            className="w-[104px] flex-shrink-0 rounded-lg bg-[#EEF3FA] flex items-center justify-center text-[11px] font-bold text-[#1D5AA6]"
            style={{ aspectRatio: '3 / 2' }}
          >
            {HAPPY_LABEL}
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-[13px] font-bold text-stone-800 leading-snug line-clamp-2">{kuji.title}</p>
          {kuji.price != null && (
            <p className="text-xs text-stone-500 mt-0.5">
              <b className="text-stone-700">{kuji.price.toLocaleString()}円</b>/回
            </p>
          )}
          {labels.length > 0 && (
            <div className="flex flex-wrap gap-1 mt-1">
              {labels.slice(0, MAX_STORE_CHIPS).map(l => (
                <span key={l} className="text-[10px] leading-none px-1.5 py-[3px] rounded-full bg-stone-100 text-stone-600 font-semibold">{l}</span>
              ))}
              {labels.length > MAX_STORE_CHIPS && (
                <span className="text-[10px] leading-none px-1 py-[3px] text-stone-400 font-semibold">他{labels.length - MAX_STORE_CHIPS}</span>
              )}
            </div>
          )}
        </div>
      </Link>
      {calendar && kuji.release_at && (
        <div className="flex-shrink-0 border-l border-stone-100">
          <AddToCalendar icsHref={happyIcsHref(kuji.slug)} googleHref={happyGoogleHref(kuji.slug)} label="カレンダー_予定表のHappyくじ" />
        </div>
      )}
    </div>
  )
}
