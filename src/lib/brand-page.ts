import { learnSeries, nextPredicted, seriesKey, type ConfidenceLevel } from "../../crawler/history-model";
import type { HistoryEntry } from "@/data/history/types";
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
  return earliestOccurrence(patterns.map((p) => nextOccurrence(p, today)));
}

/** 후보들 중 가장 먼저 시작하는 것. 기록 규칙과 기본 패턴을 함께 비교할 때 쓴다 */
export function earliestOccurrence(candidates: (PatternOccurrence | null)[]): PatternOccurrence | null {
  let best: PatternOccurrence | null = null;
  for (const o of candidates) {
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
  today: string,
): string {
  if (!next) return `${brandName} 세일 일정과 정기 세일 패턴을 한눈에 확인하세요. 아직 알려진 다음 일정은 없어요.`;
  const title = displayTitle(next.title);
  return `${brandName}의 다음 세일은 ${title}, ${rangeLabel(next.start, next.end, today)}${next.expected ? " 예상" : ""}입니다. 지난 일정과 정기 세일 패턴도 확인하세요.`;
}

/** "YYYY-MM-DD" → "M/D" */
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

export interface SeriesHistoryView {
  series: string;
  /** 최근 회차부터. 타임라인 표시용 */
  timeline: { start: string; end: string; confidence: HistoryEntry["confidence"]; sourceUrl: string }[];
  /** 오래된 해부터. label이 null이면 그해 기록 없음 */
  years: { year: number; label: string | null }[];
  /** 배운 규칙 한 문장 (회차가 1개뿐이면 null) */
  rule: string | null;
  /** 시기별 규칙 (연 여러 번 열리는 행사) */
  slotRules: string[];
  level: ConfidenceLevel | null;
  confidence: number | null;
  n: number;
  next: { start: string; end: string } | null;
  sourceUrl: string;
}

/** 한 해의 회차들을 짧게: 1번이면 "11/1~11/11", 몇 번이면 시작일만 "3/1, 5/31", 많으면 "12회" */
function yearLabel(list: HistoryEntry[]): string {
  if (list.length === 1) return `${md(list[0].start)}~${md(list[0].end)}`;
  if (list.length <= 4) return list.map((e) => md(e.start)).join(", ");
  return `${list.length}회`;
}

/**
 * 브랜드 페이지 "최근 5년" 섹션: 행사별 연도 목록 + 배운 규칙·신뢰도·다음 예상일.
 * 연도는 올해 포함 최근 span년 (시작일의 해 기준).
 */
export function brandHistory(history: HistoryEntry[], brandId: string, today: string, span = 5, patterns: PatternRule[] = []): SeriesHistoryView[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of history) {
    if (e.brandId !== brandId) continue;
    const k = seriesKey(e.brandId, e.series);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const ty = Number(today.slice(0, 4));
  const out: SeriesHistoryView[] = [];
  for (const list of groups.values()) {
    const sorted = [...list].sort((a, b) => cmp(a.start, b.start));
    const model = learnSeries(sorted);
    const predicted = model ? nextPredicted(model, today) : null;
    // 기록이 1번뿐이라 규칙을 못 배웠으면 같은 이름의 기본 패턴으로 다음 예상일을 채운다.
    // (상단 히어로에는 패턴 예상이 뜨는데 이 표만 "다음 예상일 없음"이 되는 모순 방지)
    const norm = (t: string) => t.replace(/\s+/g, "").toLowerCase();
    const match = predicted ? undefined : patterns.find((p) => p.brandId === brandId && norm(p.title) === norm(sorted[0].series));
    const fallback = match ? nextOccurrence(match, today) : null;
    const next = predicted ?? fallback;
    const years = Array.from({ length: span }, (_, i) => ty - span + 1 + i).map((year) => {
      const inYear = sorted.filter((e) => Number(e.start.slice(0, 4)) === year);
      return { year, label: inYear.length ? yearLabel(inYear) : null };
    });
    out.push({
      series: sorted[0].series,
      timeline: [...sorted].reverse().slice(0, 6).map((e) => ({ start: e.start, end: e.end, confidence: e.confidence, sourceUrl: e.sourceUrl })),
      years,
      rule: model?.explanation ?? null,
      slotRules: model && model.slots.length > 1 ? model.slots.map((s) => `${s.month}월: ${s.explanation}`) : [],
      level: model?.level ?? null,
      confidence: model?.confidence ?? null,
      n: sorted.length,
      next: next ? { start: next.start, end: next.end } : null,
      sourceUrl: sorted[sorted.length - 1].sourceUrl,
    });
  }
  return out.sort((a, b) => cmp(a.next?.start ?? "9999", b.next?.start ?? "9999") || a.series.localeCompare(b.series));
}

/**
 * "최근 5년" 타임라인에 이미 나온 지난 일정은 뺀다.
 * 수집된 일정과 기록 데이터에 같은 세일이 양쪽으로 들어가면 같은 날짜가 두 섹션에 겹쳐 보인다.
 * 기간이 겹치는 일정은 같은 회차로 보고, 타임라인에 없는 지난 일정만 남긴다.
 */
export function pastNotInHistory(past: SaleEvent[], views: SeriesHistoryView[]): SaleEvent[] {
  const ranges = views.flatMap((v) => v.timeline);
  if (ranges.length === 0) return past;
  return past.filter((e) => !ranges.some((t) => e.start <= t.end && t.start <= e.end));
}

/** 과거 기록 규칙으로 가장 먼저 열릴 것으로 보이는 회차 (브랜드 페이지 히어로용) */
export function nextHistoryEvent(views: SeriesHistoryView[]): PatternOccurrence | null {
  const v = views.filter((x) => x.next).sort((a, b) => cmp(a.next!.start, b.next!.start))[0];
  return v ? { title: v.series, start: v.next!.start, end: v.next!.end, sourceUrl: v.sourceUrl } : null;
}

/** 과거 기록으로 규칙을 배운 행사 이름 (기본 패턴 목록에서 빼기용) */
export function modeledSeries(views: SeriesHistoryView[]): Set<string> {
  return new Set(views.filter((v) => v.rule).map((v) => v.series.replace(/\s+/g, "").toLowerCase()));
}

export interface BuyJudgment {
  verdict: string;
  reason: string;
}

/** 할인 문구에서 가장 큰 % 숫자. 예: "최대 46%" → 46, 없으면 null */
export function maxDiscountPercent(discount: string | undefined): number | null {
  if (!discount) return null;
  const nums = [...discount.matchAll(/(\d+(?:\.\d+)?)\s*%/g)].map((m) => Number(m[1]));
  return nums.length ? Math.max(...nums) : null;
}

/**
 * "지금 사도 될까" 한 줄 판단. 근거를 계산할 수 있을 때만 돌려준다.
 * - 진행 중 세일: 할인율이 지난 세일 최대 할인율과 견줄 수 있을 때만 판단
 * - 세일 전: 다음 세일(확정 또는 예상)까지 남은 날수로 판단. 예상이면 문구에 예상임을 밝힌다
 * 기록이 얇은 브랜드(과거 기록 3건 미만)는 확정 일정이 임박했을 때만 판단한다.
 */
export function buyJudgment(input: {
  today: string;
  next: { title: string; start: string; end: string; expected: boolean; discount?: string } | null;
  pastDiscounts: (string | undefined)[];
  historyCount: number;
}): BuyJudgment | null {
  const { today, next, historyCount } = input;
  if (!next) return null;
  const title = displayTitle(next.title);
  const live = next.start <= today && next.end >= today;

  if (live) {
    const now = maxDiscountPercent(next.discount);
    const pastMax = Math.max(0, ...input.pastDiscounts.map((d) => maxDiscountPercent(d) ?? 0));
    if (now === null || pastMax === 0) return null;
    if (now >= pastMax * 0.9) {
      return { verdict: "지금 사도 괜찮아요", reason: `진행 중인 ${title} 할인율이 최대 ${now}%로, 지난 세일에서 본 가장 큰 할인율(${pastMax}%)과 비슷한 수준이에요.` };
    }
    if (now < pastMax * 0.7) {
      return { verdict: "급하지 않으면 다음 세일을 기다려 보세요", reason: `지금은 최대 ${now}%인데, 지난 세일에서는 최대 ${pastMax}%까지 할인한 적이 있어요.` };
    }
    return { verdict: "필요한 물건이면 지금 사도 돼요", reason: `지금 최대 ${now}% 할인 중이에요. 지난 세일 최대 할인율은 ${pastMax}%였어요.` };
  }

  const until = diffDays(today, next.start);
  if (until < 0) return null;
  // 예상 일정은 기록이 어느 정도 쌓였을 때만 판단 근거로 쓴다
  if (next.expected && historyCount < 3) return null;
  const when = next.expected ? `${rangeLabel(next.start, next.end, today)}쯤으로 예상되는 ${title}` : `${rangeLabel(next.start, next.end, today)} ${title}`;
  if (until <= 14) return { verdict: "조금만 기다리세요", reason: `${when}까지 ${until}일 남았어요.` };
  if (until <= 45) return { verdict: "기다릴 만해요", reason: `${when}까지 ${until}일 남았어요. 급하지 않으면 그때 사는 게 나아요.` };
  // 46일 넘게 남으면 기다리는 쪽이 손해일 수 있어, 구간을 비우지 않고 같은 기준으로 판단한다
  return { verdict: "급하면 지금 사도 돼요", reason: `다음 세일인 ${when}까지 ${until}일 남았어요. 두 달 가까이 기다릴 게 아니라면 지금 사도 괜찮아요.` };
}
