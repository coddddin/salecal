import type { Metadata } from "next";
import { LoginNotice } from "@/components/login-notice";
import { SITE_DESCRIPTION, SITE_NAME, SITE_URL } from "@/lib/site";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: SITE_NAME, template: `%s · ${SITE_NAME}` },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["세일", "세일 일정", "할인", "올리브영 세일", "무신사 세일", "쿠팡", "스팀 세일", "쇼핑 캘린더"],
  openGraph: {
    type: "website",
    locale: "ko_KR",
    url: "/",
    siteName: SITE_NAME,
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_NAME,
    description: SITE_DESCRIPTION,
  },
  // 아이콘은 파일 규칙으로 자동 연결된다 (metadata.icons 보다 우선):
  //   app/icon.svg → 브라우저 탭, app/apple-icon.tsx → iOS 홈 화면
  // 공유 이미지도 파일 규칙: app/opengraph-image.tsx → og:image, twitter:image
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
        <LoginNotice />
      </body>
    </html>
  );
}
