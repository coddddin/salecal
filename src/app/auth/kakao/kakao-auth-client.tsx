"use client";

import { FirebaseError } from "firebase/app";
import { getAuth, signInWithCustomToken } from "firebase/auth";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { firebaseApp } from "@/lib/firebase";
import { safeReturnTo } from "@/lib/return-to";

const ERRORS: Record<string, string> = {
  "auth/invalid-custom-token": "로그인 정보가 올바르지 않아요. 다시 시도해 주세요.",
  "auth/custom-token-mismatch": "서버와 사이트의 Firebase 프로젝트 설정이 달라요. 관리자에게 알려 주세요.",
  "auth/network-request-failed": "네트워크 오류로 로그인하지 못했어요. 잠시 후 다시 시도해 주세요.",
  "auth/user-disabled": "사용이 중지된 계정이에요.",
};

export function KakaoAuthClient() {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [returnTo, setReturnTo] = useState("/");

  useEffect(() => {
    // 개발 모드(StrictMode)에서 effect 가 두 번 돌아도 한 번만 처리
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.hash.slice(1));
    const token = params.get("token");
    const target = safeReturnTo(params.get("returnTo"));
    // 토큰이 주소창·방문 기록에 남지 않도록 바로 지운다
    window.history.replaceState(null, "", window.location.pathname);

    const fail = (msg: string) =>
      queueMicrotask(() => {
        setReturnTo(target);
        setError(msg);
      });

    const app = firebaseApp();
    if (!token) return fail("로그인 정보가 없어요. 처음부터 다시 시도해 주세요.");
    if (!app) return fail("Firebase 설정이 없습니다 (.env 확인)");

    // 응답이 너무 오래 없으면 멈춘 채로 두지 않고 다시 시도 안내를 보여 준다
    const slow = window.setTimeout(() => fail("로그인이 오래 걸리고 있어요. 네트워크를 확인하고 다시 시도해 주세요."), 20_000);
    signInWithCustomToken(getAuth(app), token)
      .then(() => {
        window.clearTimeout(slow);
        router.replace(target);
      })
      .catch((err: unknown) => {
        window.clearTimeout(slow);
        const code = err instanceof FirebaseError ? err.code : "";
        console.warn("[auth] 카카오 로그인 실패:", code || err);
        fail(ERRORS[code] ?? `로그인에 실패했어요 (${code || "알 수 없는 오류"})`);
      });
  }, [router]);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="sr-only">카카오 로그인</h1>
      {error ? (
        <>
          <p role="alert" className="max-w-sm text-sm leading-relaxed text-danger">
            {error}
          </p>
          <div className="flex gap-3 text-sm">
            {/* API 라우트로 가는 전체 페이지 이동이라 Link 대신 a */}
            <a href={`/api/auth/kakao/start?returnTo=${encodeURIComponent(returnTo)}`} className="-my-2 py-2 text-accent underline underline-offset-2">
              카카오 로그인 다시 시도
            </a>
            <Link href={returnTo} className="-my-2 py-2 text-muted underline underline-offset-2">
              돌아가기
            </Link>
          </div>
        </>
      ) : (
        <p className="flex items-center gap-2 text-sm text-muted" role="status">
          <span aria-hidden className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" />
          카카오 로그인 중…
        </p>
      )}
    </main>
  );
}
