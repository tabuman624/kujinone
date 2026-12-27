import type { Metadata } from "next";
import { Geist } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import BottomNav from "./components/BottomNav";
import SideNav from "./components/SideNav";
import A8Script from "./components/A8Script";
import XIcon from "./components/XIcon";
import Link from "next/link";
import { OG_BASE, OG_IMAGE, X_HANDLE, X_URL } from "./lib/siteMeta";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  metadataBase: new URL('https://kujinone.com'),
  title: {
    default: "一番くじ 期待値計算ツール | くじのね",
    template: "%s | くじのね",
  },
  description: "一番くじ（いちばんくじ・1番くじ）の期待値を無料で計算。目当ての賞が当たるまでの平均費用を秒で算出。発売スケジュール・ヤフオク落札相場も確認できます。",
  openGraph: {
    title: "くじのね | 一番くじ期待値計算",
    description: "一番くじの期待値を無料で計算。狙う賞を選ぶだけ、登録不要です。",
    url: "https://kujinone.com",
    ...OG_BASE,
    images: [OG_IMAGE],
  },
  // タイトル・説明・画像は各ページの openGraph から Next.js が自動で補う（app/lib/siteMeta.ts）
  twitter: {
    card: "summary_large_image",
    site: X_HANDLE,
  },
  robots: {
    index: true,
    follow: true,
    "max-image-preview": "large",
  },
  verification: {
    google: "Sjo1gHcZIajNjfXIWQqWzgsLlCAT19ePlb3SnTbUwZ4",
  },
  other: {
    "google-adsense-account": "ca-pub-9006140407795306",
  },
  icons: {
    icon: "/favicon.svg",
  },
};

const organizationJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Organization',
  name: 'くじのね',
  url: 'https://kujinone.com',
  logo: 'https://kujinone.com/logo.png',
  description: '一番くじの期待値計算・発売スケジュール・相場情報サイト',
  // サイトと X アカウントが同じ運営者であることを検索エンジンに伝える
  sameAs: [X_URL],
};

const websiteJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'WebSite',
  name: 'くじのね',
  alternateName: '一番くじ 期待値計算ツール',
  url: 'https://kujinone.com',
  description: '一番くじ（いちばんくじ・1番くじ）の期待値を無料で計算。目当ての賞が当たるまでの平均費用を秒で算出できます。',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ja" className={geistSans.variable}>
      <head>
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd) }} />
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(websiteJsonLd) }} />
        {/* 見出し・値段の丸ゴシック（Zen Maru Gothic、2026-12 の作り直し）。next/font で入れると日本語の文字の
            ファイル（太さごとに約120個）がデプロイに毎回入るので、Google Fonts から読む。
            使う文字の分だけ、font-maru を使うページで初めて読み込まれる。 */}
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        {/* この警告は pages/ の作りのためのもの。ルートの layout は全ページに入るので当てはまらない */}
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Zen+Maru+Gothic:wght@700;900&display=swap" />
        <script async src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-9006140407795306" crossOrigin="anonymous"></script>
      </head>
      {/* GA4 は本番のアドレス（kujinone.com）で開いたときだけ読み込む（2026-12-21）。
          手元の確認（localhost）やプレビューの URL でも読み込んでいて、日本の Direct に短い訪問が混ざっていた。
          イベントを送るコードはどれも window.gtag?.() なので、読み込まないときは何もしない。 */}
      <Script id="gtag-init" strategy="afterInteractive">{`
        if (location.hostname === 'kujinone.com') {
          window.dataLayer = window.dataLayer || [];
          window.gtag = function(){ window.dataLayer.push(arguments); };
          window.gtag('js', new Date());
          window.gtag('config', 'G-88R7X8E7B0');
          var s = document.createElement('script');
          s.async = true;
          s.src = 'https://www.googletagmanager.com/gtag/js?id=G-88R7X8E7B0';
          document.head.appendChild(s);
        }
      `}</Script>
      <body className="min-h-full bg-stone-100 text-stone-800">

        {/* PC: サイドナビ */}
        <SideNav />

        {/* コンテンツエリア */}
        <div className="md:pl-60">
          <div className="max-w-4xl mx-auto bg-white min-h-screen pb-24 md:pb-10 md:border-x md:border-stone-200 md:shadow-sm">
            {children}
            <div className="flex flex-col items-center gap-2 py-4 px-6">
              <nav className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-stone-400">
                <Link href="/data" className="hover:text-shu transition-colors">データで見る一番くじ</Link>
                <Link href="/method" className="hover:text-shu transition-colors">期待値の計算方法</Link>
                <Link href="/about" className="hover:text-shu transition-colors">このサイトについて</Link>
                <Link href="/contact" className="hover:text-shu transition-colors">お問い合わせ</Link>
                <Link href="/terms" className="hover:text-shu transition-colors">利用規約</Link>
                <Link href="/privacy" className="hover:text-shu transition-colors">プライバシー</Link>
              </nav>
              <a
                href={X_URL}
                target="_blank"
                rel="noopener noreferrer"
                aria-label="くじのねのXアカウント"
                className="inline-flex items-center gap-1.5 text-xs text-stone-400 hover:text-shu transition-colors"
              >
                <XIcon className="w-3.5 h-3.5" />
                <span>X (旧Twitter)</span>
              </a>
              {/* 公式のサイトと間違われないように、全ページに出す（2026-12-27）。
                  発売日・賞などは公式サイトの掲載から取っていることは、/about と /method に書いてある。
                  Happyくじも載せるようになったので、発売元は名指しせず「各くじの発売元」にした（同じ日） */}
              <p className="text-center text-xs text-stone-400 leading-relaxed">
                くじのねは個人が運営する非公式のサイトです。<br />
                各くじの発売元とは関係ありません。
              </p>
              <p className="text-center text-xs text-stone-300">当サイトはアフィリエイト広告を利用しています</p>
            </div>
          </div>
        </div>

        {/* スマホ: ボトムナビ */}
        <BottomNav />

        <A8Script />

      </body>
    </html>
  );
}
