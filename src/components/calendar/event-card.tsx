"use client";

import Link from "next/link";
import { useBrands } from "@/components/brands-context";
import { CATEGORY_LABEL } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { daysLeft, daysUntil, phaseOf } from "@/lib/calendar";
import { displayTitle } from "@/lib/display";
import { rangeLabel } from "@/lib/dates";
import { evidenceOf } from "@/lib/evidence";
import { cn } from "@/lib/utils";
import { catVar } from "./shared";

export function StatusPill({ event }: { event: SaleEvent }) {
  return event.status === "confirmed" ? (
    <span className="rounded-full bg-live/15 px-2 py-0.5 text-[11px] font-semibold text-live">확정</span>
  ) : (
    <span className="rounded-full border border-dashed px-2 py-0.5 text-[11px] font-semibold text-muted">예상</span>
  );
}

export function TimingLabel({ event, today }: { event: SaleEvent; today: string }) {
  const phase = phaseOf(event, today);
  if (phase === "live") {
    const left = daysLeft(event, today);
    return (
      <span className={cn("text-xs font-semibold", left <= 2 ? "text-rose-500" : "text-live")}>
        {left === 0 ? "오늘 종료" : `D-${left} 종료`}
      </span>
    );
  }
  if (phase === "upcoming") return <span className="text-xs font-semibold text-muted">D-{daysUntil(event, today)} 시작</span>;
  return <span className="text-xs text-muted">종료됨</span>;
}

export function EventCard({ event, today, onClick }: { event: SaleEvent; today: string; onClick: () => void }) {
  const { byId, accents } = useBrands();
  const brand = byId[event.brandId];
  const color = catVar(brand?.category ?? "marketplace");
  const accent = accents[event.brandId] ?? color;
  return (
    <div
      className="group relative flex w-full items-center gap-3 rounded-xl border bg-surface p-3 text-left transition hover:border-[color:var(--c)]"
      style={{ "--c": color } as React.CSSProperties}
    >
      <span
        className="grid size-10 shrink-0 place-items-center rounded-lg text-sm font-bold"
        style={{ backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, color }}
      >
        {brand?.name.slice(0, 1)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-1.5 text-xs text-muted">
          {brand ? (
            <Link
              href={`/brand/${encodeURIComponent(brand.id)}`}
              prefetch={false}
              className="relative z-10 font-semibold hover:underline"
              style={{ color: accent }}
              title={`${brand.name} 세일 일정 보기`}
            >
              {brand.name}
            </Link>
          ) : null}
          · {brand && CATEGORY_LABEL[brand.category]}
        </span>
        <button
          type="button"
          onClick={onClick}
          className="mt-0.5 block w-full truncate text-left font-semibold outline-none after:absolute after:inset-0 after:rounded-xl focus-visible:after:ring-2 focus-visible:after:ring-accent"
        >
          {displayTitle(event.title)}
        </button>
        <span className="mt-0.5 block text-xs text-muted">{rangeLabel(event.start, event.end)} · {evidenceOf(event).short}</span>
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <TimingLabel event={event} today={today} />
        <StatusPill event={event} />
      </span>
    </div>
  );
}
