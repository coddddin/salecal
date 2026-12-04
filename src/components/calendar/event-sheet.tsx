"use client";

import { Bell, BellOff, CalendarDays, CalendarPlus, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useBrands } from "@/components/brands-context";
import { useSubscription } from "@/components/subscription-context";
import { CATEGORY_LABEL } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { label, rangeLabel } from "@/lib/dates";
import { displayTitle } from "@/lib/display";
import { evidenceOf } from "@/lib/evidence";
import { signInWithGoogle } from "@/lib/use-auth";
import { DiscountPill, EventCard, StatusPill, TimingLabel } from "./event-card";
import { ReportButton } from "./report-button";
import { catVar } from "./shared";

export type SheetState = { kind: "event"; event: SaleEvent } | { kind: "day"; day: string; events: SaleEvent[] } | null;

export function EventSheet({
  state,
  today,
  onClose,
  onSelect,
}: {
  state: SheetState;
  today: string;
  onClose: () => void;
  onSelect: (e: SaleEvent) => void;
}) {
  return (
    <Sheet open={state !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent>
        {state?.kind === "event" && <EventDetail event={state.event} today={today} />}
        {state?.kind === "day" && (
          <>
            <SheetTitle className="text-xl font-bold">{label(state.day)}</SheetTitle>
            <SheetDescription className="text-sm text-muted">이 날 진행되는 세일 {state.events.length}개</SheetDescription>
            <div className="flex flex-col gap-2">
              {state.events.length === 0 && <p className="text-sm text-muted">진행 중인 세일이 없어요.</p>}
              {state.events.map((e) => (
                <EventCard key={e.id} event={e} today={today} onClick={() => onSelect(e)} />
              ))}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

function EventDetail({ event, today }: { event: SaleEvent; today: string }) {
  const { byId, accents } = useBrands();
  const brand = byId[event.brandId];
  const color = catVar(brand?.category ?? "marketplace");
  const accent = accents[event.brandId] ?? color;
  const evidence = evidenceOf(event);
  const verified = new Date(event.verifiedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <div className="flex items-center gap-2 text-sm">
        {brand ? (
          <Link href={`/brand/${encodeURIComponent(brand.id)}`} className="font-semibold hover:underline" style={{ color: accent }}>
            {brand.name}
          </Link>
        ) : null}
        <span className="text-muted">· {brand && CATEGORY_LABEL[brand.category]}</span>
        {event.origin === "auto" && (
          <span className="ml-auto mr-8 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted" title="공식 공지에서 자동으로 수집한 일정">
            🤖 자동 수집
          </span>
        )}
      </div>
      <SheetTitle className="-mt-2 pr-8 text-2xl leading-tight font-bold">{displayTitle(event.title)}</SheetTitle>
      <SheetDescription asChild>
        <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
          <span className="font-medium">{rangeLabel(event.start, event.end)}</span>
          <TimingLabel event={event} today={today} />
          <StatusPill event={event} />
        </div>
      </SheetDescription>

      {event.discount && (
        <p className="flex items-center gap-2 text-sm">
          <span className="text-muted">할인</span>
          <DiscountPill discount={event.discount} className="px-3 py-1 text-base" />
        </p>
      )}

      {event.summary && <p className="text-sm leading-relaxed text-muted">{event.summary}</p>}

      <div className="rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
        <p className="font-medium text-foreground">
          {evidence.line}
          {evidence.kind === "pattern" && (
            <>
              {" · "}
              <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">
                근거 보기
              </a>
            </>
          )}
        </p>
        {evidence.domains.length > 0 && (
          <ul className="mt-1.5 flex flex-wrap gap-1">
            {evidence.domains.slice(0, 5).map((d) => (
              <li key={d} className="max-w-full truncate rounded-full border bg-surface px-2 py-0.5 text-[11px]">
                {d}
              </li>
            ))}
            {evidence.domains.length > 5 && <li className="px-1 py-0.5 text-[11px]">+{evidence.domains.length - 5}</li>}
          </ul>
        )}
        <p className="mt-1.5">
          {event.status === "expected" && "공식 발표가 나오면 확정으로 바뀌어요. "}
          마지막 확인: {verified} ·{" "}
          <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
            출처 보기
          </a>
        </p>
      </div>

      <div className="mt-2 flex flex-col gap-2">
        <Button asChild>
          <a href={brand?.url ?? event.sourceUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink /> {brand ? `${brand.name} 바로가기` : "행사 페이지로 이동"}
          </a>
        </Button>
        <div className="grid grid-cols-2 gap-2">
          <Button variant="outline" asChild>
            <a href={`/api/calendar.ics?event=${encodeURIComponent(event.id)}`}>
              <CalendarPlus /> 내 캘린더에 추가
            </a>
          </Button>
          <FollowButton brandId={event.brandId} />
        </div>
        {brand && (
          <Button variant="ghost" asChild>
            <Link href={`/brand/${encodeURIComponent(brand.id)}`}>
              <CalendarDays /> {brand.name} 브랜드 페이지
            </Link>
          </Button>
        )}
        <FollowHint brandId={event.brandId} />
        {!event.sample && <ReportButton eventId={event.id} />}
      </div>
    </>
  );
}

/** 이 브랜드 구독 켜기/끄기. 로그아웃 상태면 로그인부터. */
function FollowButton({ brandId }: { brandId: string }) {
  const sub = useSubscription();
  const [loginError, setLoginError] = useState<string | null>(null);
  const following = sub.isFollowing(brandId);

  if (!sub.user) {
    return (
      <div className="flex flex-col">
        <Button
          variant="outline"
          disabled={sub.authLoading}
          title="로그인이 필요해요"
          onClick={async () => setLoginError(await signInWithGoogle())}
        >
          <Bell /> 이 브랜드 알림 받기
        </Button>
        {loginError && <p className="mt-1 text-xs text-rose-500">{loginError}</p>}
      </div>
    );
  }

  return (
    <Button
      variant={following ? "ghost" : "outline"}
      disabled={!sub.ready || sub.busy}
      aria-pressed={following}
      onClick={() => sub.toggleBrand(brandId)}
    >
      {following ? <BellOff /> : <Bell />} {following ? "알림 끄기" : "이 브랜드 알림 받기"}
    </Button>
  );
}

function FollowHint({ brandId }: { brandId: string }) {
  const sub = useSubscription();
  if (sub.error) return <p className="text-center text-xs text-rose-500">{sub.error}</p>;
  if (!sub.user || !sub.isFollowing(brandId)) return null;
  return <p className="text-center text-xs text-muted">알림 받는 중 · 사이드바의 &apos;내 알림&apos;에서 캘린더 주소를 확인하세요</p>;
}
