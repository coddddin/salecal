"use client";

import { Bell, Check, Copy, LogIn, RefreshCw, X } from "lucide-react";
import { useState } from "react";
import { useBrands } from "@/components/brands-context";
import { useSubscription } from "@/components/subscription-context";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { ALARM_DAYS, type AlarmDays } from "@/lib/ics";
import { signInWithGoogle } from "@/lib/use-auth";

const ALARM_LABEL: Record<AlarmDays, string> = { 0: "당일", 1: "1일 전", 3: "3일 전" };

/** 사이드바의 "내 알림" 버튼 + 패널 */
export function AlertsButton() {
  const [open, setOpen] = useState(false);
  const { user, brands } = useSubscription();
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex flex-col items-center justify-center gap-1 rounded-xl border bg-surface px-1 py-2.5 text-center text-[11px] leading-tight text-muted transition hover:border-accent hover:text-foreground"
        title={user && brands.length ? `브랜드 ${brands.length}개 구독 중` : "관심 브랜드 세일을 내 캘린더로"}
      >
        <Bell className="size-4 text-accent" />
        <span className="font-medium text-foreground">내 알림</span>
        {user && brands.length ? <span>{brands.length}개 구독</span> : null}
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>{open && <AlertsPanel />}</SheetContent>
      </Sheet>
    </>
  );
}

function AlertsPanel() {
  const sub = useSubscription();
  const { byId } = useBrands();
  const [loginError, setLoginError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const header = (
    <div>
      <SheetTitle className="text-xl font-bold">내 알림</SheetTitle>
      <SheetDescription className="mt-1 text-sm text-muted">
        관심 브랜드를 고르면 나만의 캘린더 주소가 생겨요. 구글·애플 캘린더에 추가하면 세일 시작과 종료 전에 알려 줘요.
      </SheetDescription>
    </div>
  );

  if (sub.authLoading) return header;

  if (!sub.user) {
    return (
      <div className="flex flex-col gap-5">
        {header}
        <Button onClick={async () => setLoginError(await signInWithGoogle())}>
          <LogIn /> Google로 로그인
        </Button>
        {loginError && <p className="text-sm text-rose-500">{loginError}</p>}
      </div>
    );
  }

  if (!sub.ready) return header;

  const feedUrl = sub.feedToken ? `${window.location.origin}/api/calendar.ics?feed=${sub.feedToken}` : null;

  const copy = async () => {
    if (!feedUrl) return;
    try {
      await navigator.clipboard.writeText(feedUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // 클립보드 권한이 없으면 입력칸을 직접 선택해 복사
    }
  };

  return (
    <div className="flex flex-col gap-6">
      {header}

      <section>
        <h3 className="mb-2 text-sm font-semibold">구독 중인 브랜드</h3>
        {sub.brands.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted">
            아직 없어요. 세일 일정을 눌러 <b className="text-foreground">이 브랜드 알림 받기</b>를 선택해 보세요.
          </p>
        ) : (
          <ul className="flex flex-wrap gap-1.5">
            {sub.brands.map((id) => (
              <li key={id}>
                <span className="flex items-center gap-1 rounded-full border bg-surface py-1 pr-1 pl-2.5 text-xs font-medium">
                  {byId[id]?.name ?? id}
                  <button
                    type="button"
                    onClick={() => sub.toggleBrand(id)}
                    disabled={sub.busy}
                    className="rounded-full p-0.5 text-muted hover:bg-surface-2 hover:text-foreground disabled:opacity-50"
                    aria-label={`${byId[id]?.name ?? id} 알림 끄기`}
                  >
                    <X className="size-3.5" />
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section>
        <label className="flex items-center justify-between gap-2 text-sm font-semibold">
          세일 시작 알림
          <select
            value={sub.alarmDays}
            onChange={(e) => sub.setAlarmDays(Number(e.target.value) as AlarmDays)}
            disabled={sub.busy}
            className="h-9 rounded-lg border bg-background px-2 text-sm font-normal outline-none focus:border-accent"
          >
            {ALARM_DAYS.map((n) => (
              <option key={n} value={n}>
                {ALARM_LABEL[n]}
              </option>
            ))}
          </select>
        </label>
        <p className="mt-1 text-xs text-muted">3일 이상 이어지는 세일은 종료 전날 &quot;곧 종료&quot; 알림도 있어요.</p>
      </section>

      {sub.error && <p className="text-sm text-rose-500">{sub.error}</p>}

      <section>
        <h3 className="mb-2 text-sm font-semibold">내 캘린더 주소</h3>
        {feedUrl ? (
          <>
            <div className="flex gap-2">
              <input
                readOnly
                value={feedUrl}
                onFocus={(e) => e.currentTarget.select()}
                className="h-9 min-w-0 flex-1 rounded-lg border bg-background px-3 text-xs outline-none focus:border-accent"
                aria-label="내 캘린더 주소"
              />
              <Button variant="outline" onClick={copy}>
                {copied ? <Check /> : <Copy />} {copied ? "복사됨" : "복사"}
              </Button>
            </div>
            <p className="mt-1 text-xs text-muted">이 주소를 아는 사람은 구독 브랜드 목록을 볼 수 있어요. 다른 사람과 공유하지 마세요.</p>

            <div className="mt-4 flex flex-col gap-3 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
              <div>
                <b className="block text-sm text-foreground">구글 캘린더</b>
                PC에서 calendar.google.com → 왼쪽 <b className="text-foreground">다른 캘린더 +</b> → <b className="text-foreground">URL로 추가</b>에 주소를 붙여넣기.
                구글은 구독 캘린더의 알림을 따르지 않으니, 추가된 캘린더의 설정 → <b className="text-foreground">기본 알림</b>(예: 종일 일정 하루 전)을 켜 주세요.
              </div>
              <div>
                <b className="block text-sm text-foreground">애플 캘린더</b>
                iPhone: 설정 → 캘린더 → 계정 → 계정 추가 → 기타 → <b className="text-foreground">구독 캘린더 추가</b>에 주소 붙여넣기.
                Mac: 캘린더 앱 → 파일 → 새로운 캘린더 구독. 또는{" "}
                <a href={feedUrl.replace(/^https?:/, "webcal:")} className="text-accent underline underline-offset-2">
                  여기를 눌러 바로 구독
                </a>
                .
              </div>
              <p>캘린더 앱은 몇 시간마다 주소를 확인하므로, 구독 브랜드를 바꾸면 반영까지 시간이 걸릴 수 있어요.</p>
            </div>

            <Button variant="ghost" size="sm" className="mt-2 text-muted" onClick={() => sub.resetFeedToken()} disabled={sub.busy}>
              <RefreshCw /> 주소 새로 만들기 (예전 주소는 끊김)
            </Button>
          </>
        ) : (
          <p className="text-sm text-muted">브랜드를 하나 구독하면 주소가 만들어져요.</p>
        )}
      </section>
    </div>
  );
}
