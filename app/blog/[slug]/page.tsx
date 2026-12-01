import type { Metadata } from 'next'
import Link from 'next/link'
import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import { renderArticleMarkdown } from '../../lib/markdown'
import { notFound } from 'next/navigation'
import ReadingProgress from './ReadingProgress'
import { CompareCTA, SellCTA } from '../../components/BlogAffiliateCTA'
import LatestKujiTable, { loadLatestKujiRows } from './LatestKujiTable'
import PriceDistribution from './PriceDistribution'
import { OG_BASE, X_HANDLE, X_URL } from '../../lib/siteMeta'

// 記事本文は静的だが、LatestKujiTable/PriceDistributionが「直近N日」の実データを
// 動的に集計している。revalidateが無いとビルド時点の値で凍結されてしまうため指定する。
export const revalidate = 86400
// パラメータはコード／リポジトリ内ファイル由来で、generateStaticParamsが全件を返す。
// 存在しないURL（botのアクセス等）の404がISRにキャッシュされWritesを生むのを防ぐため、未知のパラメータは即404にする。
export const dynamicParams = false

// 「相場と比較して判断しよう」「駿河屋の買取がラク」と本文で明言しているのに
// 外部リンクが1本も無かった記事だけに、対応するCTAを差し込む。
const COMPARE_CTA_SLUGS = new Set([
  'ichiban-kuji-last-one', 'kuji-vs-mercari', 'ichiban-kuji-toha',
  'ichiban-kuji-price-drop',
  'kitaichi-toha', 'ichiban-kuji-how-many', 'ichiban-kuji-sougaku',
])
const SELL_CTA_SLUGS = new Set([
  'ichiban-kuji-sell-where', 'ichiban-kuji-all-buy',
])

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const { slug } = await params
  const filePath = path.join(process.cwd(), 'posts', `${slug}.md`)
  if (!fs.existsSync(filePath)) notFound()
  const raw = fs.readFileSync(filePath, 'utf-8')
  const { data } = matter(raw)
  const description = String(data.summary || '')
  return {
    title: String(data.title),
    description,
    alternates: { canonical: `/blog/${slug}` },
    openGraph: {
      title: String(data.title),
      description,
      url: `https://kujinone.com/blog/${slug}`,
      ...OG_BASE,
      type: 'article',
      // 画像は同じフォルダの opengraph-image.tsx（記事タイトル入り）。ここで images を書くとそちらが使われなくなる
    },
  }
}

function fmt(d: string) {
  const dt = new Date(d)
  return `${dt.getMonth() + 1}月${dt.getDate()}日`
}

// gray-matterはYAMLのdate-likeな値をDateオブジェクトにパースするため、
// String()では非ISO形式（"Fri May 01 2026 ..."）になり構造化データとして無効になる。
function toISODate(d: unknown): string {
  return new Date(d as string | number | Date).toISOString().slice(0, 10)
}

function extractFAQ(content: string): { q: string; a: string }[] {
  const lines = content.split('\n')
  const items: { q: string; a: string }[] = []
  let i = 0
  while (i < lines.length) {
    const qMatch = lines[i].match(/^###\s+Q[.．]\s*(.+)/)
    if (qMatch) {
      const question = qMatch[1].trim()
      const answerLines: string[] = []
      i++
      // 次の見出しで止める（## まとめ などの本文が最後の答えに混ざらないように）
      while (i < lines.length && !lines[i].match(/^#{1,6}\s/)) {
        const line = lines[i].trim()
        if (line) answerLines.push(line)
        i++
      }
      const answer = answerLines.join(' ').replace(/^A[.．]\s*/, '').replace(/[*_`#]/g, '').trim()
      if (answer) items.push({ q: question, a: answer })
    } else {
      i++
    }
  }
  return items
}

export default async function BlogDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>
}) {
  const { slug } = await params
  const filePath = path.join(process.cwd(), 'posts', `${slug}.md`)
  if (!fs.existsSync(filePath)) notFound()
  const raw = fs.readFileSync(filePath, 'utf-8')
  const { data, content } = matter(raw)
  // style: talk ＝ 話しかける書き方の記事（.claude/skills/column-writing/SKILL.md、2026-12-01）
  const talk = data.style === 'talk'
  const html = await renderArticleMarkdown(content, { talk })
  const latestKujiRows = slug === 'ichiban-kuji-last-one' ? await loadLatestKujiRows() : []
  const date = fmt(String(data.date))
  const updatedDate = data.updated ? fmt(String(data.updated)) : null
  // 読む時間は、図の HTML を除いた文字数で数える
  const readMins = Math.max(1, Math.round(content.replace(/<[^>]+>/g, '').replace(/\s+/g, '').length / 500))

  const jsonLd = {
    '@context': 'https://schema.org',
    '@type': 'Article',
    headline: String(data.title),
    description: String(data.summary || ''),
    datePublished: toISODate(data.date),
    dateModified: toISODate(data.updated || data.date),
    author: { '@type': 'Organization', name: 'くじのね', url: 'https://kujinone.com' },
    publisher: { '@type': 'Organization', name: 'くじのね', url: 'https://kujinone.com', logo: { '@type': 'ImageObject', url: 'https://kujinone.com/logo.png' } },
    url: `https://kujinone.com/blog/${slug}`,
  }

  // 同カテゴリの関連記事（最大3件、自記事除く）
  const postsDir = path.join(process.cwd(), 'posts')
  const allFiles = fs.readdirSync(postsDir).filter(f => f.endsWith('.md'))
  const relatedPosts = allFiles
    .map(f => {
      const s = f.replace('.md', '')
      const { data: d } = matter(fs.readFileSync(path.join(postsDir, f), 'utf-8'))
      return { slug: s, title: String(d.title), category: String(d.category || ''), date: String(d.date) }
    })
    .filter(p => p.slug !== slug && p.category === String(data.category))
    .sort((a, b) => b.date.localeCompare(a.date))
    .slice(0, 3)

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://kujinone.com' },
      { '@type': 'ListItem', position: 2, name: 'コラム', item: 'https://kujinone.com/blog' },
      { '@type': 'ListItem', position: 3, name: String(data.title), item: `https://kujinone.com/blog/${slug}` },
    ],
  }

  const faqItems = extractFAQ(content)
  const faqJsonLd = faqItems.length > 0 ? {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: faqItems.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  } : null

  return (
    <main className="kj-text bg-ground pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {faqJsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(faqJsonLd) }} />}
      <ReadingProgress />

      {/* 2026-12 の作り直し：上は墨色の帯（くじページと同じ） */}
      <header className="bg-sumi text-white px-4 pt-3 pb-6">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF]">
          <Link href="/" className="hover:text-white">ホーム</Link>
          <span aria-hidden="true">›</span>
          <Link href="/blog" className="hover:text-white">コラム</Link>
        </nav>
        <p className="mt-2.5 flex flex-wrap gap-x-3 gap-y-1 text-[11px] text-[#BDB5AF] tabular-nums">
          <span>{date} 公開</span>
          {updatedDate && <span>{updatedDate} 更新</span>}
          <span>約{readMins}分で読めます</span>
          {data.author && <span>書いた人：{String(data.author)}</span>}
        </p>
        <h1 className="mt-2 font-maru font-black text-[22px] leading-[1.45]">{String(data.title)}</h1>
      </header>

      <article className={`kuji-prose--article ${talk ? 'kuji-prose--talk ' : ''}px-5 pt-3`} dangerouslySetInnerHTML={{ __html: html }} />

      {slug === 'ichiban-kuji-last-one' && <LatestKujiTable rows={latestKujiRows} />}
      {slug === 'ichiban-kuji-toha' && <PriceDistribution />}

      {COMPARE_CTA_SLUGS.has(slug) && <CompareCTA />}
      {SELL_CTA_SLUGS.has(slug) && <SellCTA />}

      <section className="px-4 pt-8">
        <Link
          href="/calc"
          className="flex items-center justify-center h-12 rounded-md bg-shu-fill text-white font-maru font-bold text-[15px] hover:bg-shu-ink"
        >
          期待値を計算する
        </Link>
        {/* 本文のすぐ後に置く。読み終わったときに効く導線 */}
        <p className="mt-4 text-xs leading-relaxed text-ink-2">
          発売前日のお知らせと、毎週の集計をXで投稿しています。
          <br />
          <a href={X_URL} target="_blank" rel="noopener noreferrer" className="font-bold text-shu-ink hover:underline">{X_HANDLE} をフォロー</a>
        </p>
      </section>

      {relatedPosts.length > 0 && (
        <section aria-labelledby="related-h" className="px-4 pt-7">
          <h2 id="related-h" className="font-maru font-black text-lg mb-2.5">あわせて読む</h2>
          <div className="bg-white border-[1.5px] border-line rounded-lg">
            {relatedPosts.map((post, i) => (
              <Link
                key={post.slug}
                href={`/blog/${post.slug}`}
                className={`flex items-center justify-between gap-2 min-h-[52px] px-3.5 py-2 text-[13px] leading-snug text-sumi hover:text-shu-ink ${i > 0 ? 'border-t border-rule' : ''}`}
              >
                {post.title}
                <span aria-hidden="true" className="text-shu-ink">→</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <nav aria-label="ほかのコラム" className="px-4 pt-5 flex flex-col">
        {String(data.category) !== '基礎' && (
          <Link href="/blog/ichiban-kuji-toha" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">一番くじの基本から読む</Link>
        )}
        <Link href="/blog" className="flex items-center min-h-11 text-[13px] text-shu-ink hover:underline">コラムの一覧へ</Link>
      </nav>
    </main>
  )
}

export async function generateStaticParams() {
  const postsDir = path.join(process.cwd(), 'posts')
  const files = fs.readdirSync(postsDir).filter(f => f.endsWith('.md'))
  return files.map(f => ({ slug: f.replace('.md', '') }))
}
