"use client";

import { X } from "lucide-react";
import { useEffect, useState } from "react";

const MESSAGES: Record<string, string> = {
  cancelled: "카카오 로그인을 취소했어요.",
  unavailable: "지금은 카카오 로그인을 쓸 수 없어요. Google로 로그인해 주세요.",
  failed: "카카오 로그인에 실패했어요. 잠시 후 다시 시도해 주세요.",
};

/**
 * 카카오 로그인에서 돌아올 때 붙는 ?login=cancelled|unavailable|failed 를 한 번만 알려 주고 주소에서 지운다.
 * (useSearchParams 대신 effect 에서 window.location 을 읽어 정적 화면을 깨지 않게 함)
 */
export function LoginNotice() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    const url = new URL(window.location.href);
    const code = url.searchParams.get("login");
    if (code === null) return;
    url.searchParams.delete("login");
    window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    const text = MESSAGES[code];
    if (text) queueMicrotask(() => setMessage(text));
  }, []);

  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(null), 6000);
    return () => clearTimeout(timer);
  }, [message]);

  if (!message) return null;
  return (
    <div
      role="status"
      className="fixed inset-x-4 bottom-4 z-[70] mx-auto flex max-w-sm items-center gap-3 rounded-xl border bg-surface px-4 py-3 text-sm shadow-lg"
    >
      <span className="flex-1">{message}</span>
      <button type="button" onClick={() => setMessage(null)} className="rounded p-0.5 text-muted hover:text-foreground" aria-label="닫기">
        <X className="size-4" />
      </button>
    </div>
  );
}
