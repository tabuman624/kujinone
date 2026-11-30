'use client'
import Link from 'next/link'
import { useState } from 'react'

// コラムの一覧（2026-12 の作り直し）。まず読む1本と、分類のタブでしぼれる一覧。
// タブは、選んだタブと下の一覧が1枚の紙につながる形（くじページと同じ）。

type Post = {
  slug: string
  title: string
  date: string
  summary: string
  category: string
}

const CATEGORIES = ['すべて', '基礎', '期待値', '攻略', '相場', '景品'] as const

function fmt(d: string) {
  const dt = new Date(d)
  return `${dt.getMonth() + 1}月${dt.getDate()}日`
}

export default function BlogTabs({ featured, posts }: { featured: Post; posts: Post[] }) {
  const [selected, setSelected] = useState<string>('すべて')
  const filtered = selected === 'すべて' ? posts : posts.filter(p => p.category === selected)
  // 記事が0件の分類はタブを出さない（記事をまとめて分類が空になっても、空のタブを見せないため）
  const visibleCategories = CATEGORIES.filter(cat => cat === 'すべて' || posts.some(p => p.category === cat))

  return (
    <>
      <section aria-labelledby="first-h" className="px-4 pt-5">
        <h2 id="first-h" className="font-maru font-black text-lg mb-2.5">まず読むなら</h2>
        <Link href={`/blog/${featured.slug}`} className="block bg-white border-[1.5px] border-line rounded-lg p-4 hover:border-shu-ink">
          <span className="relative inline-block font-maru font-black text-[11px] leading-none pl-3 pr-1.5 py-[3px] rounded-[3px] bg-shu-fill text-white">
            <span aria-hidden="true" className="absolute left-1 top-1.5 w-1 h-1 rounded-full bg-white" />
            {featured.category}
          </span>
          <span className="block mt-2 font-maru font-black text-[17px] leading-snug text-sumi">{featured.title}</span>
          <span className="mt-1.5 text-xs leading-relaxed text-ink-2 line-clamp-2">{featured.summary}</span>
        </Link>
      </section>

      <section aria-label="記事の一覧" className="px-4 pt-6">
        <div role="tablist" aria-label="分類" className="relative z-[1] flex gap-1">
          {visibleCategories.map(cat => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={selected === cat}
              onClick={() => setSelected(cat)}
              className={`kj-anim flex-1 h-11 -mb-[1.5px] rounded-t-lg border-[1.5px] border-line font-maru font-black text-[13px] transition-colors ${
                selected === cat ? 'bg-white text-sumi border-b-white shadow-[inset_0_3px_0_var(--color-shu-fill)]' : 'bg-tab-off text-ink-2 hover:text-sumi'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
        <div role="tabpanel" className="bg-white border-[1.5px] border-line rounded-b-lg">
          <p className="px-3 pt-2.5 pb-2 text-xs text-ink-2">{filtered.length}本</p>
          {filtered.map(post => (
            <Link key={post.slug} href={`/blog/${post.slug}`} className="block border-t border-rule px-3 py-3 hover:bg-ground">
              <span className="flex items-center gap-2">
                <span className="relative inline-block font-maru font-black text-[11px] leading-none pl-3 pr-1.5 py-[3px] rounded-[3px] bg-tag text-shu-ink">
                  <span aria-hidden="true" className="absolute left-1 top-1.5 w-1 h-1 rounded-full bg-white" />
                  {post.category}
                </span>
                <span className="text-[11px] text-ink-2 tabular-nums">{fmt(post.date)}</span>
              </span>
              <span className="block mt-1.5 text-[14px] font-bold leading-snug text-sumi">{post.title}</span>
              <span className="block mt-1 text-xs text-ink-2 truncate">{post.summary}</span>
            </Link>
          ))}
        </div>
      </section>
    </>
  )
}
