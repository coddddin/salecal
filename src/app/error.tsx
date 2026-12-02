"use client"; // 오류 경계는 클라이언트 컴포넌트여야 한다

import Link from "next/link";
import { useEffect } from "react";
import { StatusScreen } from "@/components/status-screen";
import { Button } from "@/components/ui/button";

export default function Error({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  // 서버 오류는 운영 환경에서 메시지 대신 digest(서버 로그 대조용 식별자)만 전달된다
  const digest = error instanceof Error && "digest" in error && typeof error.digest === "string" ? error.digest : null;

  return (
    <StatusScreen
      code="오류"
      title="화면을 불러오지 못했어요"
      actions={
        <>
          <Button onClick={() => retry()}>다시 시도</Button>
          <Button variant="outline" asChild>
            <Link href="/">세일 달력으로 가기</Link>
          </Button>
        </>
      }
    >
      잠시 후 다시 시도해 주세요. 문제가 계속되면 새로고침해 보세요.
      {digest && <span className="mt-2 block font-mono text-xs">오류 번호 {digest}</span>}
    </StatusScreen>
  );
}
