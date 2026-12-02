"use client";

import { Bell, CalendarPlus, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useBrands } from "@/components/brands-context";
import { CATEGORY_LABEL } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { label, rangeLabel } from "@/lib/dates";
import { EventCard, StatusPill, TimingLabel } from "./event-card";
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
  const brand = useBrands().byId[event.brandId];
  const color = catVar(brand?.category ?? "marketplace");
  const verified = new Date(event.verifiedAt).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

  return (
    <>
      <div className="flex items-center gap-2 text-sm">
        <span className="font-semibold" style={{ color }}>
          {brand?.name}
        </span>
        <span className="text-muted">· {brand && CATEGORY_LABEL[brand.category]}</span>
        {event.origin === "auto" && (
          <span className="ml-auto mr-8 rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted" title="공식 공지에서 자동으로 수집한 일정">
            🤖 자동 수집
          </span>
        )}
      </div>
      <SheetTitle className="-mt-2 pr-8 text-2xl leading-tight font-bold">{event.title}</SheetTitle>
      <SheetDescription asChild>
        <div className="flex flex-wrap items-center gap-2 text-sm text-foreground">
          <span className="font-medium">{rangeLabel(event.start, event.end)}</span>
          <TimingLabel event={event} today={today} />
          <StatusPill event={event} />
        </div>
      </SheetDescription>

      {event.summary && <p className="text-sm leading-relaxed text-muted">{event.summary}</p>}

      <div className="rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
        {event.status === "expected"
          ? "과거 일정 패턴으로 예상한 날짜예요. 공식 발표가 나오면 확정으로 바뀌어요."
          : event.origin === "auto"
            ? "공식 공지 또는 여러 언론 보도에서 자동으로 확인한 일정이에요."
            : "공식 채널에서 발표를 확인한 일정이에요."}
        <br />
        마지막 확인: {verified} ·{" "}
        <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
          출처 보기
        </a>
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
          <Button variant="outline" disabled title="알림 기능 준비 중">
            <Bell /> 알림 받기
          </Button>
        </div>
        {!event.sample && <ReportButton eventId={event.id} />}
      </div>
    </>
  );
}
