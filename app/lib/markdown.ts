import { marked } from 'marked'

// 本文Markdown中の画像（news-postsでは記事冒頭のバナー1枚のみ）は寸法指定なしの
// 生<img>になり、読み込み完了時にレイアウトが押し下げられてCLSが発生していた。
// width/height(+aspect-ratio)で読み込み前から表示領域を確保する。
// この画像は見出し直下＝LCP候補になりうるため、loading="lazy"は付けない。
const articleRenderer = {
  image({ href, title, text }: { href: string; title: string | null; text: string }) {
    const alt = text ? ` alt="${text}"` : ''
    const titleAttr = title ? ` title="${title}"` : ''
    return `<img src="${href}"${alt}${titleAttr} width="1200" height="630" style="aspect-ratio:1200/630" decoding="async">`
  },
}

marked.use({ renderer: articleRenderer })

const FAQ_HEADING = 'よくある疑問'

// 話しかける書き方の記事（frontmatter の style: talk。2026-12-01）だけの形。
// ・最初の見出しの前に「この記事の内容」を入れる（「よくある疑問」は入れない）
// ・「### Q. 〜」と答えの段落を、たためる形（details）にする。構造化データは page.tsx が Markdown から作るので変わらない
function shapeTalkArticle(html: string): string {
  let n = 0
  const toc: string[] = []
  let out = html.replace(/<h2>([\s\S]*?)<\/h2>/g, (_, inner: string) => {
    n += 1
    if (inner.trim() !== FAQ_HEADING) {
      toc.push(`<a href="#s${n}"><span class="kj-toc__n">${toc.length + 1}</span>${inner}</a>`)
    }
    return `<h2 id="s${n}">${inner}</h2>`
  })
  if (toc.length >= 3) {
    const nav = `<nav class="kj-toc" aria-labelledby="kj-toc-h"><div id="kj-toc-h" class="kj-toc__h">この記事の内容</div>${toc.join('')}</nav>`
    out = out.replace(/<h2 id="s1">/, `${nav}<h2 id="s1">`)
  }
  out = out.replace(
    /<h3>Q[.．]\s*([\s\S]*?)<\/h3>\s*((?:<p>[\s\S]*?<\/p>\s*)+)/g,
    (_, q: string, a: string) => `<details class="kj-faq"><summary>${q.trim()}</summary>${a.replace(/<p>A[.．]\s*/, '<p>').trim()}</details>`,
  )
  return out.replace(/(?:<details class="kj-faq">[\s\S]*?<\/details>\s*)+/g, m => `<div class="kj-faq-list">${m.trim()}</div>`)
}

// 表は白い紙（.kj-table）で囲む。スマホで列の多い表を、紙ごと横に動かせるようにするため（2026-12 の作り直し）
// talk の記事は1文1行で書くので、Markdown の改行をそのまま改行にする（breaks）
export async function renderArticleMarkdown(content: string, opts: { talk?: boolean } = {}): Promise<string> {
  const raw = await marked(content, opts.talk ? { breaks: true } : undefined)
  const html = raw.replace(/<table>/g, '<div class="kj-table"><table>').replace(/<\/table>/g, '</table></div>')
  return opts.talk ? shapeTalkArticle(html) : html
}
