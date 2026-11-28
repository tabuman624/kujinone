'use client'

// フィギュア買取ネット（A8）の宅配買取リンク。
// A8 の決まりで、広告コード（リンクの文言・リンク先・1×1 の画像）は書き換えられず、リンクだけを抜き出して
// 自前のボタンにすることもできない。なのでコードは文字列のまま置き（改行の削除と target の追加は A8 が認める範囲）、
// 枠・色・↗・【PR】・説明の行はコードの外に付ける。枠いっぱいを押せるようにする指定は globals.css の .a8-box。
const FIGURE_KAITORI_A8_HTML =
  '<a href="https://px.a8.net/svt/ejp?a8mat=4BGVY2+EYTC0Q+2P0S+BYLJM" rel="nofollow" target="_blank">アニメグッズやコスプレ衣装、DVD、漫画もまとめて売れる！フィギュア買取ネット</a>' +
  '<img border="0" width="1" height="1" src="https://www18.a8.net/0.gif?a8mat=4BGVY2+EYTC0Q+2P0S+BYLJM" alt="">'

export default function BuybackLink({
  eventLabel,
  className = '',
  style,
}: {
  eventLabel: string
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <div
      className={`a8-box relative flex items-center gap-3 p-3 border rounded-xl bg-green-50 border-green-200 text-green-700 press ${className}`}
      style={style}
      onClick={(e) => {
        // 枠のどこを押してもリンク（a）が受けるので、a が押されたときだけ数える
        if (!(e.target instanceof Element) || !e.target.closest('a')) return
        window.gtag?.('event', 'affiliate_click', {
          link_label: eventLabel,
          page_path: window.location.pathname,
        })
      }}
    >
      <div className="flex-1">
        <p className="text-sm font-bold">
          <span dangerouslySetInnerHTML={{ __html: FIGURE_KAITORI_A8_HTML }} />【PR】
        </p>
        <p className="text-xs opacity-70">宅配買取。送料・返送料は無料、箱なしも買取対象</p>
      </div>
      <span className="text-sm">↗</span>
    </div>
  )
}
