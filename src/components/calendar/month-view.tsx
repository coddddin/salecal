"use client";

import { useBrands } from "@/components/brands-context";
import type { SaleEvent } from "@/data/types";
import { layoutWeek, monthWeeks } from "@/lib/calendar";
import { parse } from "@/lib/dates";
import { displayTitle, shortTitle } from "@/lib/display";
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
  const { byId, accents } = useBrands();
  const weeks = monthWeeks(month).map((days) => layoutWeek(days, events, MAX_LANES));

  return (
    <div className="overflow-hidden rounded-2xl border bg-surface">
      <div className="grid grid-cols-7 border-b">
        {WD.map((d, i) => (
          <div
            key={d}
            className={cn("py-2 text-center text-xs font-medium text-muted", i === 0 && "text-sunday", i === 6 && "text-saturday")}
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
                  >
                    <span className="sr-only">{parse(day).getUTCMonth() + 1}월 </span>
                    <span
                      className={cn(
                        "grid size-6 place-items-center rounded-full text-xs font-medium",
                        outside && "text-muted/60",
                        !outside && i === 0 && "text-sunday",
                        !outside && i === 6 && "text-saturday",
                        isToday && "bg-accent font-bold text-accent-fg",
                      )}
                    >
                      {parse(day).getUTCDate()}
                    </span>
                    <span className="sr-only">일 일정 보기</span>
                    {week.hidden[day] ? (
                      <span className="mt-auto text-[11px] leading-none font-medium whitespace-nowrap text-muted">
                        +{week.hidden[day]}<span className="max-sm:sr-only">개 더</span>
                      </span>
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
                const title = displayTitle(b.event.title);
                const barTitle = shortTitle(b.event.title, brand?.name);
                return (
                  <button
                    key={b.event.id}
                    type="button"
                    onClick={() => onSelect(b.event)}
                    title={`${brand?.name} · ${title}${b.event.discount ? ` · ${b.event.discount}` : ""}`}
                    style={{ ...eventColorStyle(brand?.category, accents[b.event.brandId]), gridColumn: `${b.col + 1} / span ${b.span}`, gridRow: b.lane + 1 }}
                    className={cn(
                      "pointer-events-auto mx-0.5 flex min-w-0 items-center gap-0.5 rounded-md border-l-[3px] border-l-[var(--a)] px-0.5 text-left text-[10px] leading-none font-medium transition hover:brightness-110 sm:gap-1 sm:px-1.5 sm:text-[11px]",
                      b.continuesBefore && "rounded-l-none border-l-0 pl-2",
                      b.continuesAfter && "rounded-r-none",
                      b.event.status === "expected" && "ev-expected",
                    )}
                  >
                    {brand && (
                      <span className="max-w-[45%] min-w-0 shrink truncate text-[9px] font-semibold text-[var(--a)] sm:text-[11px]">{brand.name}</span>
                    )}
                    <span className="min-w-0 flex-1 truncate">
                      {barTitle}
                      {b.event.discount && b.span >= 3 && <span className="hidden lg:inline"> · {b.event.discount}</span>}
                    </span>
                  </button>
                );
              })}
            </div>

            {/* 지난 날짜: 칸과 그 위의 막대를 함께 어둡게 (클릭은 그대로 통과) */}
            <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-7">
              {week.days.map((day) => (
                <div key={day} className={day < today ? "bg-background/60" : undefined} />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
}
