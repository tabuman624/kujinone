import type { Metadata } from 'next'
import fs from 'fs'
import path from 'path'
import matter from 'gray-matter'
import Link from 'next/link'
import BlogTabs from './BlogTabs'

export const metadata: Metadata = {
  title: '一番くじ コラム・攻略記事',
  description: '一番くじの期待値・確率・攻略法をわかりやすく解説するコラム集。初心者から上級者まで役立つ情報をお届けします。',
  alternates: {
    canonical: '/blog',
    types: { 'application/rss+xml': '/blog/feed.xml' },
  },
}

export default function BlogPage() {
  const postsDir = path.join(process.cwd(), 'posts')
  const files = fs.readdirSync(postsDir).filter(f => f.endsWith('.md'))

  const posts = files
    .map(filename => {
      const slug = filename.replace('.md', '')
      const raw = fs.readFileSync(path.join(postsDir, filename), 'utf-8')
      const { data } = matter(raw)
      return {
        slug,
        title: String(data.title || ''),
        date: String(data.date || ''),
        summary: String(data.summary || ''),
        category: String(data.category || ''),
      }
    })
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())

  const featuredIdx = posts.findIndex(p => p.slug === 'kitaichi-toha')
  const featured = featuredIdx >= 0 ? posts[featuredIdx] : posts[0]
  const rest = posts.filter(p => p.slug !== featured.slug)

  const breadcrumbJsonLd = {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: [
      { '@type': 'ListItem', position: 1, name: 'ホーム', item: 'https://kujinone.com' },
      { '@type': 'ListItem', position: 2, name: 'コラム', item: 'https://kujinone.com/blog' },
    ],
  }

  return (
    <main className="kj-text bg-ground pb-10">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(breadcrumbJsonLd) }} />
      {/* 2026-12 の作り直し：上は墨色の帯（くじページと同じ） */}
      <header className="bg-sumi text-white px-4 pt-3 pb-5">
        <nav aria-label="パンくずリスト" className="flex items-center gap-1 text-[11px] text-[#BDB5AF] mb-2.5">
          <Link href="/" className="hover:text-white">ホーム</Link>
          <span aria-hidden="true">›</span>
          <span className="text-[#D6D3D1]">コラム</span>
        </nav>
        <h1 className="font-maru font-black text-[26px] leading-tight">一番くじ コラム</h1>
        <p className="mt-1 text-[13px] text-[#D6D3D1]">期待値や相場の調べ方など、全{posts.length}本。</p>
      </header>

      <BlogTabs featured={featured} posts={rest} />
    </main>
  )
}
