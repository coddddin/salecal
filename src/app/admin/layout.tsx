import type { Metadata } from "next";

// page.tsx는 클라이언트 컴포넌트라 metadata를 내보낼 수 없어 레이아웃에서 지정
export const metadata: Metadata = {
  title: "관리자",
  robots: { index: false, follow: false },
};

export default function AdminLayout({ children }: LayoutProps<"/admin">) {
  return children;
}
