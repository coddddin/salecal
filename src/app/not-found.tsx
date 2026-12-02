import type { Metadata } from "next";
import Link from "next/link";
import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = { title: "페이지를 찾을 수 없어요" };

export default function NotFound() {
  return (
    <StatusScreen
      code="404"
      title="페이지를 찾을 수 없어요"
      actions={
        <Button asChild>
          <Link href="/">세일 달력으로 가기</Link>
        </Button>
      }
    >
      주소가 바뀌었거나 없는 페이지예요. 진행 중인 세일은 달력에서 확인하세요.
    </StatusScreen>
  );
}
