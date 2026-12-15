import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { LoginNotice } from "@/components/login-notice";
import { ServiceWorkerRegister } from "@/components/pwa/sw-register";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${SITE_NAME} · 브랜드 세일 일정과 다음 세일 예상`, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["세일", "세일 일정", "할인", "올리브영 세일", "무신사 세일", "쿠팡", "스팀 세일", "쇼핑 캘린더"],
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "/",
    siteName: SITE_NAME,
    title: `${SITE_NAME} · 브랜드 세일 일정과 다음 세일 예상`,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: `${SITE_NAME} · 브랜드 세일 일정과 다음 세일 예상`,
    description: SITE_DESCRIPTION,
  },
  // 홈 화면에 추가했을 때 iOS에서도 앱처럼 (주소창 없이) 열기. 매니페스트는 app/manifest.ts
  appleWebApp: { capable: true, title: SITE_NAME, statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
  // 아이콘은 파일 규칙으로 자동 연결된다 (metadata.icons 보다 우선):
  //   app/icon.svg → 브라우저 탭, app/apple-icon.tsx → iOS 홈 화면
  // 공유 이미지도 파일 규칙: app/opengraph-image.tsx → og:image, twitter:image
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0d" },
    { media: "(prefers-color-scheme: light)", color: "#f7f7f5" },
  ],
  viewportFit: "cover",
};

const themeScript = `try{var t=localStorage.getItem('theme');if(t!=='light')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">
        {children}
        <footer className="mx-auto flex w-full max-w-3xl flex-wrap items-center gap-x-4 gap-y-1 px-4 pb-8 pt-2 text-xs text-muted sm:px-6">
          <span>{SITE_NAME}</span>
          <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
            개인정보처리방침
          </Link>
          {/* 문의 창구가 정해지면 개인정보 페이지의 문의 항목과 함께 링크로 바꾼다 */}
          <Link href="/privacy" className="underline underline-offset-2 hover:text-foreground">
            문의
          </Link>
        </footer>
        <LoginNotice />
        <ServiceWorkerRegister />
        {/* Vercel Web Analytics (페이지뷰만). 패키지 없이 스크립트 태그로 붙인다.
            Vercel 대시보드에서 Analytics를 켜야 수집되고, 로컬에서는 스크립트가 없어 건너뛴다.
            커스텀 이벤트는 Pro 플랜이 필요해 아직 쓰지 않는다. */}
        {process.env.NODE_ENV === "production" && (
          <>
            <script
              dangerouslySetInnerHTML={{
                __html:
                  "window.va=window.va||function(){(window.vaq=window.vaq||[]).push(arguments)}",
              }}
            />
            <script defer src="/_vercel/insights/script.js" />
          </>
        )}
      </body>
    </html>
  );
}
