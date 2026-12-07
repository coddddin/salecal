"use client";

import { BellRing, Download, Share, SquarePlus } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { canInstall, promptInstall, subscribeInstall } from "@/lib/install-prompt";
import { currentSubscription, disablePush, enablePush, isIOS, isStandalone, pushConfigured, pushSupported } from "@/lib/push-client";

type PushState = "loading" | "on" | "off" | "denied" | "unsupported" | "ios-install";

const subscribeNone = () => () => {};
const noInstall = () => false;

/** 알림 패널 안의 "이 기기로 푸시 알림" 영역 (로그인한 사용자에게만 보인다) */
export function PushSection({ uid, hasBrands }: { uid: string; hasBrands: boolean }) {
  const [state, setState] = useState<PushState>("loading");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const installable = useSyncExternalStore(subscribeInstall, canInstall, noInstall);
  const ios = useSyncExternalStore(subscribeNone, isIOS, () => false);
  const standalone = useSyncExternalStore(subscribeNone, isStandalone, () => false);

  useEffect(() => {
    let alive = true;
    (async () => {
      let next: PushState;
      if (!pushSupported()) next = ios && !isStandalone() ? "ios-install" : "unsupported";
      else if (Notification.permission === "denied") next = "denied";
      else next = (await currentSubscription()) && Notification.permission === "granted" ? "on" : "off";
      if (alive) setState(next);
    })();
    return () => {
      alive = false;
    };
  }, [ios]);

  if (!pushConfigured) return null;

  const turnOn = async () => {
    setBusy(true);
    setError(null);
    try {
      await enablePush(uid);
      setState("on");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg === "denied") setState("denied");
      else if (msg !== "dismissed") setError("알림을 켜지 못했어요. 잠시 후 다시 시도해 주세요.");
      console.warn("[push] 켜기 실패:", err);
    } finally {
      setBusy(false);
    }
  };
  const turnOff = async () => {
    setBusy(true);
    setError(null);
    try {
      await disablePush(uid);
      setState("off");
    } catch (err) {
      console.warn("[push] 끄기 실패:", err);
      setError("알림을 끄지 못했어요.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="rounded-xl border bg-surface p-3">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold">
            <BellRing className="size-4 text-accent" /> 이 기기로 푸시 알림
          </h3>
          <p className="mt-0.5 text-xs text-muted">
            {state === "on"
              ? hasBrands
                ? "켜짐 · 구독 브랜드 세일 시작·마감 전에 알려 드려요"
                : "켜짐 · 브랜드를 구독하면 알림이 와요"
              : "캘린더 앱 없이도 휴대폰·PC로 바로 알려 드려요"}
          </p>
        </div>
        {(state === "on" || state === "off") && (
          <Button size="sm" variant={state === "on" ? "outline" : "default"} onClick={state === "on" ? turnOff : turnOn} disabled={busy}>
            {state === "on" ? "끄기" : "켜기"}
          </Button>
        )}
      </div>

      {state === "denied" && (
        <p className="mt-2 text-xs text-rose-500">
          이 브라우저에서 알림이 차단돼 있어요. 주소창의 자물쇠(사이트 설정) → 알림 → 허용으로 바꾼 뒤 다시 열어 주세요.
        </p>
      )}
      {state === "unsupported" && <p className="mt-2 text-xs text-muted">이 브라우저는 푸시 알림을 지원하지 않아요. 아래 캘린더 구독을 이용해 주세요.</p>}
      {state === "ios-install" && (
        <div className="mt-2 rounded-lg bg-surface-2 p-2.5 text-xs leading-relaxed text-muted">
          iPhone·iPad는 <b className="text-foreground">홈 화면에 추가</b>한 앱에서만 푸시를 받을 수 있어요.
          <br />
          사파리 아래쪽 <Share className="inline size-3.5 align-[-2px]" /> 공유 → <SquarePlus className="inline size-3.5 align-[-2px]" />{" "}
          <b className="text-foreground">홈 화면에 추가</b> → 홈 화면의 세일캘린더 앱에서 다시 켜 주세요.
        </div>
      )}
      {error && <p className="mt-2 text-xs text-rose-500">{error}</p>}

      {installable && !standalone && (
        <Button size="sm" variant="ghost" className="mt-2 -ml-2 text-muted" onClick={() => void promptInstall()}>
          <Download /> 앱으로 설치하기
        </Button>
      )}
    </section>
  );
}
