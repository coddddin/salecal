import type { SaleEvent } from "@/data/types";
import { addDays, dayOfWeek, diffDays, todayKST } from "./dates";

export interface BarSegment {
  event: SaleEvent;
  /** 0–6 (일~토) */
  col: number;
  span: number;
  lane: number;
  continuesBefore: boolean;
  continuesAfter: boolean;
}

export interface WeekRow {
  days: string[];
  bars: BarSegment[];
  /** 날짜별로 숨겨진(MAX_LANES 초과) 이벤트 수 */
  hidden: Record<string, number>;
}

/** 해당 월을 덮는 주(일요일 시작) 목록 */
export function monthWeeks(month: string): string[][] {
  const first = `${month}-01`;
  let cur = addDays(first, -dayOfWeek(first));
  const weeks: string[][] = [];
  do {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(cur, i)));
    cur = addDays(cur, 7);
  } while (cur.slice(0, 7) === month);
  return weeks;
}

/**
 * 구글 캘린더처럼 여러 날짜에 걸친 이벤트를 주 단위 가로 막대로 쪼개고,
 * 겹치지 않도록 레인(행)을 배정한다. 확정 일정이 위쪽 레인을 먼저, 그다음 시작이 빠른 것·긴 것 순.
 */
export function layoutWeek(days: string[], events: SaleEvent[], maxLanes: number): WeekRow {
  const weekStart = days[0];
  const weekEnd = days[6];
  const inWeek = events
    .filter((e) => e.start <= weekEnd && e.end >= weekStart)
    .sort(
      (a, b) =>
        Number(b.status === "confirmed") - Number(a.status === "confirmed") ||
        (a.start < b.start ? -1 : a.start > b.start ? 1 : 0) ||
        diffDays(b.start, b.end) - diffDays(a.start, a.end),
    );

  const laneEnds: number[] = [];
  const bars: BarSegment[] = [];
  const hidden: Record<string, number> = {};

  for (const event of inWeek) {
    const s = event.start < weekStart ? weekStart : event.start;
    const e = event.end > weekEnd ? weekEnd : event.end;
    const col = diffDays(weekStart, s);
    const endCol = diffDays(weekStart, e);
    let lane = laneEnds.findIndex((end) => end < col);
    if (lane === -1) lane = laneEnds.length;
    laneEnds[lane] = endCol;

    if (lane >= maxLanes) {
      for (let c = col; c <= endCol; c++) hidden[days[c]] = (hidden[days[c]] ?? 0) + 1;
      continue;
    }
    bars.push({
      event,
      col,
      span: endCol - col + 1,
      lane,
      continuesBefore: event.start < weekStart,
      continuesAfter: event.end > weekEnd,
    });
  }
  return { days, bars, hidden };
}

export type Phase = "live" | "upcoming" | "ended";

export function phaseOf(e: SaleEvent, today = todayKST()): Phase {
  if (e.end < today) return "ended";
  if (e.start > today) return "upcoming";
  return "live";
}

export function daysLeft(e: SaleEvent, today = todayKST()): number {
  return diffDays(today, e.end);
}

export function daysUntil(e: SaleEvent, today = todayKST()): number {
  return diffDays(today, e.start);
}
