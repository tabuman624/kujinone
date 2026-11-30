// 「注目」の記録（prize_interest.check_count を1増やす）。くじページで賞の画像を開いたときに呼ぶ。
// /calc で狙う賞を選んだときと同じキー（ki_{prizeId}）・同じ24時間の間隔を共有するので、
// 同じ人が同じ賞をどちらで操作しても、同じ日には1回しか数えない。
export function trackInterest(prizeId: number) {
  try {
    const key = `ki_${prizeId}`
    const last = localStorage.getItem(key)
    const now = Date.now()
    if (last && now - parseInt(last) < 86_400_000) return
    fetch('/api/track-interest', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ prize_id: prizeId }),
    })
    localStorage.setItem(key, String(now))
  } catch {
    // localStorage が使えない環境（プライベートブラウズなど）では数えない
  }
}
