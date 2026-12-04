import type { Pattern, SaleEvent } from "@/data/types";
import { addDays, diffDays, rangeLabel } from "./dates";
import { displayTitle } from "./display";

type PatternRule = Omit<Pattern, "id">;

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];

/** 기준일에 가장 가까운 해당 요일 (앞뒤 3일 이내). crawler/patterns.ts의 nearestWeekday와 같은 규칙 */
function nearestWeekday(date: string, weekday: number): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  let diff = (weekday - dow + 7) % 7;
  if (diff > 3) diff -= 7;
  return addDays(date, diff);
}

const pad = (n: number) => String(n).padStart(2, "0");

/** 정기 세일 규칙을 한국어 한 문장으로. 예: "매년 6월 중순 일요일에 시작해 약 11일간" */
export function describePattern(p: PatternRule): string {
  const everyMonth = p.months.length === 12;
  const months = [...p.months].sort((a, b) => a - b).join("·");
  const span = `${Math.max(1, p.days)}일간`;
  if (p.weekday !== undefined) {
    const part = p.startDay <= 10 ? "초" : p.startDay <= 20 ? "중순" : "말";
    const when = everyMonth ? `매월 ${part}` : `매년 ${months}월 ${part}`;
    return `${when} ${WEEKDAY_KO[p.weekday]}요일에 시작해 약 ${span}`;
  }
  const when = everyMonth ? `매월 ${p.startDay}일` : `매년 ${months}월 ${p.startDay}일`;
  return `${when}부터 ${span}`;
}

export interface PatternOccurrence {
  title: string;
  start: string;
  end: string;
  sourceUrl: string;
}

/** 오늘 이후(진행 중 포함)로 가장 가까운 규칙의 개최 시기 */
export function nextOccurrence(p: PatternRule, today: string): PatternOccurrence | null {
  if (!p.enabled || p.months.length === 0) return null;
  const [ty, tm] = today.split("-").map(Number);
  for (let k = -1; k <= 24; k++) {
    const m0 = tm - 1 + k;
    const y = ty + Math.floor(m0 / 12);
    const m = (((m0 % 12) + 12) % 12) + 1;
    if (!p.months.includes(m)) continue;
    const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
    let start = `${y}-${pad(m)}-${pad(Math.min(p.startDay, lastDay))}`;
    if (p.weekday !== undefined) start = nearestWeekday(start, p.weekday);
    const end = addDays(start, Math.max(1, p.days) - 1);
    if (end >= today) return { title: p.title, start, end, sourceUrl: p.sourceUrl };
  }
  return null;
}

/** 여러 규칙 중 가장 먼저 열리는(또는 진행 중인) 것 */
export function nextPatternEvent(patterns: PatternRule[], today: string): PatternOccurrence | null {
  let best: PatternOccurrence | null = null;
  for (const p of patterns) {
    const o = nextOccurrence(p, today);
    if (o && (!best || o.start < best.start)) best = o;
  }
  return best;
}

const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

/** 진행 중인 일정을 먼저, 없으면 가장 가까운 앞으로의 일정. 숨김·지난 일정은 제외 */
export function pickNextEvent(events: SaleEvent[], today: string): SaleEvent | null {
  const live = events.filter((e) => !e.hidden && e.start <= today && e.end >= today).sort((a, b) => cmp(a.end, b.end));
  if (live.length) return live[0];
  const upcoming = events
    .filter((e) => !e.hidden && e.start > today)
    .sort((a, b) => cmp(a.start, b.start) || Number(b.status === "confirmed") - Number(a.status === "confirmed"));
  return upcoming[0] ?? null;
}

/** 앞으로(진행 중 포함) 일정은 빠른 순, 지난 일정은 최근 순으로 최대 pastLimit개 */
export function splitEvents(events: SaleEvent[], today: string, pastLimit = 10): { upcoming: SaleEvent[]; past: SaleEvent[] } {
  const visible = events.filter((e) => !e.hidden);
  const upcoming = visible.filter((e) => e.end >= today).sort((a, b) => cmp(a.start, b.start) || cmp(a.end, b.end));
  const past = visible.filter((e) => e.end < today).sort((a, b) => cmp(b.start, a.start) || cmp(b.end, a.end));
  return { upcoming, past: past.slice(0, pastLimit) };
}

/** 히어로의 D-day 문구: 진행 중이면 "진행 중 · D-n 종료", 아니면 "D-n" */
export function ddayText(start: string, end: string, today: string): string {
  if (start <= today && end >= today) {
    const left = diffDays(today, end);
    return left === 0 ? "진행 중 · 오늘 종료" : `진행 중 · D-${left} 종료`;
  }
  const until = diffDays(today, start);
  return until <= 0 ? "오늘 시작" : `D-${until}`;
}

/** 메타 설명. 다음 세일 날짜를 알면 문장에 넣는다 */
export function brandDescription(
  brandName: string,
  next: { title: string; start: string; end: string; expected: boolean } | null,
): string {
  if (!next) return `${brandName} 세일 일정과 정기 세일 패턴을 한눈에 확인하세요. 아직 알려진 다음 일정은 없어요.`;
  const title = displayTitle(next.title);
  return `${brandName}의 다음 세일은 ${title}, ${rangeLabel(next.start, next.end)}${next.expected ? " 예상" : ""}입니다. 지난 일정과 정기 세일 패턴도 확인하세요.`;
}
