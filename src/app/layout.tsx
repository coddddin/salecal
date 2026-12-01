import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "세일캘린더",
  description: "올리브영, 무신사, 쿠팡, 스팀 등 주요 쇼핑 세일 일정을 한 달력에서",
};

const themeScript = `try{var t=localStorage.getItem('theme');if(t!=='light')document.documentElement.classList.add('dark')}catch(e){document.documentElement.classList.add('dark')}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" suppressHydrationWarning className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
