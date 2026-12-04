"use client";

import { LogIn } from "lucide-react";
import { Popover, Slot } from "radix-ui";
import { useEffect, useState, type ReactElement } from "react";
import { Button } from "@/components/ui/button";
import { kakaoLoginEnabled, signIn, type LoginProvider } from "@/lib/use-auth";
import { cn } from "@/lib/utils";

/** 카카오 말풍선 심볼 (카카오 로그인 디자인 가이드: 노란 배경 #FEE500 + 검은 심볼) */
function KakaoSymbol() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="size-4 shrink-0" fill="#000">
      <path d="M12 3C6.48 3 2 6.48 2 10.77c0 2.77 1.86 5.2 4.66 6.57l-.95 3.48c-.08.3.26.54.52.37l4.15-2.75c.53.07 1.07.11 1.62.11 5.52 0 10-3.48 10-7.78S17.52 3 12 3z" />
    </svg>
  );
}

/**
 * 로그인 방법 고르기: Google + 카카오 버튼 (카카오는 NEXT_PUBLIC_KAKAO_LOGIN=1 일 때만).
 * 오류는 버튼 아래에 한국어로 보여 준다.
 */
export function LoginButtons({ className, initialError = null }: { className?: string; initialError?: string | null }) {
  const [busy, setBusy] = useState<LoginProvider | null>(null);
  const [error, setError] = useState<string | null>(initialError);

  // 카카오로 이동했다가 뒤로 가기로 돌아오면(bfcache) 버튼을 다시 쓸 수 있게
  useEffect(() => {
    const onShow = (e: PageTransitionEvent) => e.persisted && setBusy(null);
    window.addEventListener("pageshow", onShow);
    return () => window.removeEventListener("pageshow", onShow);
  }, []);

  const run = async (provider: LoginProvider) => {
    setBusy(provider);
    setError(null);
    const msg = await signIn(provider);
    setError(msg);
    // 카카오는 페이지를 떠나므로 "이동 중" 상태를 유지 (실패했을 때만 풀기)
    if (provider === "google" || msg) setBusy(null);
  };

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      <Button type="button" variant="outline" onClick={() => run("google")} disabled={busy !== null}>
        <LogIn /> {busy === "google" ? "로그인 중…" : "Google로 로그인"}
      </Button>
      {kakaoLoginEnabled && (
        <Button
          type="button"
          onClick={() => run("kakao")}
          disabled={busy !== null}
          className="bg-[#FEE500] text-black/85 hover:bg-[#FEE500] hover:opacity-90"
        >
          <KakaoSymbol /> {busy === "kakao" ? "카카오로 이동 중…" : "카카오 로그인"}
        </Button>
      )}
      {error && (
        <p role="alert" className="text-xs leading-relaxed text-rose-500">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * 버튼(children)을 누르면 로그인 방법을 고르는 작은 창을 띄운다.
 * 카카오 로그인이 꺼져 있으면 예전처럼 바로 Google 팝업을 열고, 실패했을 때만 창에 오류를 보여 준다.
 */
export function LoginPopover({
  children,
  align = "center",
  side = "bottom",
}: {
  children: ReactElement;
  align?: "start" | "center" | "end";
  side?: "top" | "bottom" | "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const googleDirect = async () => {
    const msg = await signIn("google");
    if (msg) {
      setError(msg);
      setOpen(true);
    }
  };

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (!o) setError(null);
      }}
    >
      {kakaoLoginEnabled ? (
        <Popover.Trigger asChild>{children}</Popover.Trigger>
      ) : (
        <Popover.Anchor asChild>
          <Slot.Root onClick={googleDirect}>{children}</Slot.Root>
        </Popover.Anchor>
      )}
      <Popover.Portal>
        <Popover.Content
          align={align}
          side={side}
          sideOffset={6}
          collisionPadding={12}
          className="z-[60] w-60 rounded-xl border bg-surface p-3 shadow-lg outline-none"
        >
          <p className="mb-2 text-xs text-muted">로그인이 필요해요</p>
          <LoginButtons key={error ?? ""} initialError={error} />
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
