import { supabase } from '../../lib/supabase'

const WINDOW_DAYS = 30
const BUCKET_SIZE = 100

export default async function PriceDistribution() {
  const today = new Date().toISOString().slice(0, 10)
  const windowStartDate = new Date()
  windowStartDate.setDate(windowStartDate.getDate() - WINDOW_DAYS)
  const windowStart = windowStartDate.toISOString().slice(0, 10)

  const { data: kujiList } = await supabase
    .from('kuji')
    .select('price')
    .gte('release_at', windowStart)
    .lte('release_at', today)

  if (!kujiList || kujiList.length === 0) return null

  const buckets = new Map<number, number>()
  for (const { price } of kujiList) {
    const bucket = Math.floor(price / BUCKET_SIZE) * BUCKET_SIZE
    buckets.set(bucket, (buckets.get(bucket) ?? 0) + 1)
  }
  const sorted = Array.from(buckets.entries()).sort((a, b) => a[0] - b[0])
  const maxCount = Math.max(...sorted.map(([, c]) => c))
  // いちばん多い値段の帯（同じ数なら全部）
  const topBuckets = sorted.filter(([, c]) => c === maxCount).map(([b]) => b)

  // 2026-12-01：コラムの「話しかける書き方」に合わせて見た目と文を作り直した（白い紙に棒を並べる）
  return (
    <section aria-labelledby="price-dist-h" className="px-5 pt-8">
      <h2 id="price-dist-h" className="font-maru font-black text-[19px] leading-snug">直近{WINDOW_DAYS}日に出たくじの値段</h2>
      <p className="mt-2 text-[13.5px] leading-[1.85] text-ink-3">
        直近{WINDOW_DAYS}日に発売された{kujiList.length}本です。
        <br />
        いちばん多いのは、{topBuckets.map(b => `${b.toLocaleString()}円台`).join('と')}。
      </p>
      <div className="mt-3 bg-white border-[1.5px] border-line rounded-lg px-3 py-2.5">
        {sorted.map(([bucket, count]) => (
          <div key={bucket} className="grid grid-cols-[5em_minmax(0,1fr)_2.6em] items-center gap-2.5 min-h-[30px]">
            <span className="text-[12.5px] font-bold" style={{ fontVariantNumeric: 'tabular-nums' }}>
              {bucket.toLocaleString()}円台
            </span>
            <span
              className={`block h-3 rounded-r ${topBuckets.includes(bucket) ? 'bg-shu-fill' : 'bg-[#B5ACA4]'}`}
              style={{ width: `${(count / maxCount) * 100}%` }}
            />
            <span className="text-right font-maru font-black text-[13px]" style={{ fontVariantNumeric: 'tabular-nums' }}>{count}本</span>
          </div>
        ))}
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-ink-2">毎日更新しています。</p>
    </section>
  )
}
