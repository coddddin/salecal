"use client";

import { useBrands } from "@/components/brands-context";
import type { SaleEvent } from "@/data/types";
import { layoutWeek, monthWeeks } from "@/lib/calendar";
import { parse } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { eventColorStyle } from "./shared";

const WD = ["일", "월", "화", "수", "목", "금", "토"];
const MAX_LANES = 4;
const LANE_H = 24;

interface Props {
  month: string;
  today: string;
  events: SaleEvent[];
  onSelect: (e: SaleEvent) => void;
  onSelectDay: (day: string) => void;
}

export function MonthView({ month, today, events, onSelect, onSelectDay }: Props) {
  const { byId } = useBrands();
  const weeks = monthWeeks(month).map((days) => layoutWeek(days, events, MAX_LANES));

  return (
    <div className="overflow-hidden rounded-2xl border bg-surface">
      <div className="grid grid-cols-7 border-b">
        {WD.map((d, i) => (
          <div
            key={d}
            className={cn("py-2 text-center text-xs font-medium text-muted", i === 0 && "text-rose-500", i === 6 && "text-sky-500")}
          >
            {d}
          </div>
        ))}
      </div>

      {weeks.map((week) => {
        const lanes = Math.min(MAX_LANES, Math.max(1, ...week.bars.map((b) => b.lane + 1)));
        return (
          <div key={week.days[0]} className="relative border-b last:border-b-0">
            {/* 날짜 칸 */}
            <div className="grid grid-cols-7">
              {week.days.map((day, i) => {
                const outside = day.slice(0, 7) !== month;
                const isToday = day === today;
                return (
                  <button
                    key={day}
                    type="button"
                    onClick={() => onSelectDay(day)}
                    className={cn(
                      "flex flex-col items-start border-r p-1.5 text-left last:border-r-0 hover:bg-surface-2/60",
                      outside && "bg-surface-2/40",
                    )}
                    style={{ minHeight: 34 + lanes * LANE_H + 22 }}
                    aria-label={`${day} 일정 보기`}
                  >
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full text-xs font-medium",
                        outside && "text-muted/60",
                        !outside && i === 0 && "text-rose-500",
                        !outside && i === 6 && "text-sky-500",
                        isToday && "bg-accent font-bold text-accent-fg",
                      )}
                    >
                      {parse(day).getUTCDate()}
                    </span>
                    {week.hidden[day] ? (
                      <span className="mt-auto text-[11px] font-medium text-muted">+{week.hidden[day]}개 더</span>
                    ) : null}
                  </button>
                );
              })}
            </div>

            {/* 이벤트 막대 */}
            <div
              className="pointer-events-none absolute inset-x-0 top-8 grid grid-cols-7 gap-y-0.5 px-0.5"
              style={{ gridTemplateRows: `repeat(${lanes}, ${LANE_H - 2}px)` }}
            >
              {week.bars.map((b) => {
                const brand = byId[b.event.brandId];
                return (
                  <button
                    key={b.event.id}
                    type="button"
                    onClick={() => onSelect(b.event)}
                    title={`${brand?.name} · ${b.event.title}`}
                    style={{ ...eventColorStyle(brand?.category), gridColumn: `${b.col + 1} / span ${b.span}`, gridRow: b.lane + 1 }}
                    className={cn(
                      "pointer-events-auto mx-0.5 flex min-w-0 items-center gap-1 rounded-md border-l-[3px] border-l-[var(--c)] px-1.5 text-left text-[11px] leading-none font-medium transition hover:brightness-110 sm:text-xs",
                      b.continuesBefore && "rounded-l-none border-l-0 pl-2",
                      b.continuesAfter && "rounded-r-none",
                      b.event.status === "expected" && "ev-expected",
                    )}
                  >
                    {brand && !b.event.title.includes(brand.name) && (
                      <span className="hidden shrink-0 font-semibold text-[var(--c)] sm:inline">{brand.name}</span>
                    )}
                    <span className="truncate">{b.event.title}</span>
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </div>
  );
}
