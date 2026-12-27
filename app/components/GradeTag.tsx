// 「A賞」などの印。穴の開いた値札の形（2026-12 の作り直しの「景品の札」）。ラストワン賞だけ墨色。
// くじページの賞の一覧（PrizeBoard）と計算ページ、Happyくじのページ（Last賞も墨色）で使う。
export default function GradeTag({ grade }: { grade: string }) {
  const last = grade === 'ラストワン賞' || /^l(ast|@st)賞$/i.test(grade) // Happyくじの Last賞・L@ST賞（ベアブリック）
  return (
    <span
      className={`relative inline-block flex-shrink-0 font-maru font-black text-[11px] leading-none pl-3 pr-1.5 py-[3px] rounded-[3px] ${last ? 'bg-sumi text-white' : 'bg-tag text-shu-ink'}`}
    >
      <span aria-hidden="true" className="absolute left-1 top-1.5 w-1 h-1 rounded-full bg-white" />
      {grade}
    </span>
  )
}
