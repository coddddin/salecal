/**
 * 최근 5년 과거 일정(src/data/history)으로 정기 세일의 규칙을 배워 다음 일정을 추측한다.
 * 순수 함수만 둔다 (수집기와 브랜드 페이지가 같이 쓴다).
 *
 * 모델 요약
 * - 행사(brandId + series)마다 회차를 "기준 달"로 묶는다. 시작일은 기준 달 1일로부터의 날 수(offset).
 *   달의 마지막 3일에 시작하면 다음 달 행사로 본다 (5/31 시작 6월 올영세일 = 6월의 offset -1).
 *   같은 해가 겹치지 않고 시작일이 가까운 이웃 달 묶음은 하나로 합친다 (6/28·7/2 같은 흔들림).
 * - 묶음(slot)마다: 시작 요일이 75% 이상 같으면 요일 기준(중앙 offset에 가장 가까운 그 요일),
 *   아니면 날짜 기준(중앙 offset). 기간은 중앙값.
 * - 신뢰도 0~1: 표본 수, 규칙과 실제의 차이(중앙 절대 편차), 근거 종류(공식·언론·2차)로 계산.
 */
import type { HistoryEntry } from "../src/data/history/types";
import type { SaleEvent } from "../src/data/types";
import { addDays, diffDays } from "../src/lib/dates";

/** 기존 일정과 시작일이 이 일 수 이내면 같은 회차로 보고 예측하지 않는다 */
export const NEAR_DAYS = 10;
/** 이웃 달 묶음을 합칠 때 허용하는 시작일 차이 */
const MERGE_DAYS = 15;
/** 백테스트에서 예측을 그 회차의 예측으로 인정하는 범위 (일) */
const MATCH_DAYS = 25;
/** 요일 기준으로 볼 비율 */
const WEEKDAY_SHARE = 0.75;

const WEEKDAY_KO = ["일", "월", "화", "수", "목", "금", "토"];
const pad = (n: number) => String(n).padStart(2, "0");
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

export const seriesKey = (brandId: string, series: string) => `${brandId}|${norm(series)}`;

/** 기준일에 가장 가까운 해당 요일 (앞뒤 3일 이내). crawler/patterns.ts의 nearestWeekday와 같은 규칙 */
function nearestWeekday(date: string, weekday: number): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  let diff = (weekday - dow + 7) % 7;
  if (diff > 3) diff -= 7;
  return addDays(date, diff);
}

const weekdayOf = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
const lastDayOf = (y: number, m: number) => new Date(Date.UTC(y, m, 0)).getUTCDate();
const firstOf = (y: number, m: number) => `${y}-${pad(m)}-01`;

/** 기준 달 1일 + offset */
export function dateFrom(year: number, month: number, offset: number): string {
  return addDays(firstOf(year, month), offset);
}

/** 시작일 → 기준 달·offset. 달의 마지막 3일은 다음 달 행사로 본다 */
export function anchorOf(start: string): { year: number; month: number; offset: number } {
  const [y, m, d] = start.split("-").map(Number);
  const last = lastDayOf(y, m);
  if (d > last - 3) {
    const ny = m === 12 ? y + 1 : y;
    const nm = m === 12 ? 1 : m + 1;
    return { year: ny, month: nm, offset: d - last - 1 };
  }
  return { year: y, month: m, offset: d - 1 };
}

/** 주어진 기준 달(month)에서 start에 가장 가까운 해를 골라 offset을 잰다 */
function offsetIn(start: string, month: number): { year: number; offset: number } {
  const y = Number(start.slice(0, 4));
  let best = { year: y, offset: diffDays(firstOf(y, month), start) };
  for (const yy of [y - 1, y + 1]) {
    const off = diffDays(firstOf(yy, month), start);
    if (Math.abs(off) < Math.abs(best.offset)) best = { year: yy, offset: off };
  }
  return best;
}

/**
 * 중앙값 (정수). 짝수 개면 가운데 두 값 중 가장 최근 값에 가까운 쪽 (최근 경향 우선).
 * values는 오래된 순서여야 한다.
 */
function recentMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) return sorted[mid];
  const a = sorted[mid - 1];
  const b = sorted[mid];
  const latest = values[values.length - 1];
  return Math.abs(latest - a) < Math.abs(latest - b) ? a : b;
}

function plainMedian(values: number[]): number {
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

const SOURCE_SCORE: Record<HistoryEntry["confidence"], number> = { official: 1, press: 0.8, secondary: 0.5 };

export type ConfidenceLevel = "높음" | "보통" | "낮음";
export const confidenceLevel = (c: number): ConfidenceLevel => (c >= 0.75 ? "높음" : c >= 0.5 ? "보통" : "낮음");

export interface SlotOccurrence {
  /** 기준 달의 해 (12/30 시작 1월 행사면 다음 해) */
  year: number;
  start: string;
  end: string;
  offset: number;
  entry: HistoryEntry;
}

/** 한 해 중 같은 시기에 열리는 회차 묶음 (예: 올영세일 6월) */
export interface SlotModel {
  /** 기준 달 (1~12) */
  month: number;
  occurrences: SlotOccurrence[];
  count: number;
  anchor: "date" | "weekday";
  /** 기준 달 1일로부터의 중앙 시작 offset (음수면 전달 말) */
  offset: number;
  /** 요일 기준일 때 시작 요일 (0=일) */
  weekday?: number;
  /** 가장 많은 시작 요일의 횟수 */
  weekdayCount: number;
  durationDays: number;
  /** 규칙으로 계산한 날짜와 실제 시작일 차이의 중앙값 (일) */
  mad: number;
  confidence: number;
  level: ConfidenceLevel;
  /** 예: "최근 4년 모두 11월 1일 시작 (편차 0일)" */
  explanation: string;
  /** 짧은 시기 표현. 예: "11월 1일", "11월 16~24일 일요일" */
  when: string;
  active: boolean;
}

export interface SeriesModel {
  brandId: string;
  series: string;
  /** 오래된 순 */
  entries: HistoryEntry[];
  n: number;
  slots: SlotModel[];
  durationDays: number;
  confidence: number;
  level: ConfidenceLevel;
  explanation: string;
  /** 가장 최근 회차의 근거 링크 */
  sourceUrl: string;
}

/** 시작 날짜를 "M월 D일"로 (기준 달 기준 offset → 윤년이 아닌 해로 계산) */
function monthDay(month: number, offset: number): { m: number; d: number } {
  const x = dateFrom(2025, month, offset);
  return { m: Number(x.slice(5, 7)), d: Number(x.slice(8, 10)) };
}
const mdText = (month: number, offset: number) => {
  const { m, d } = monthDay(month, offset);
  return `${m}월 ${d}일`;
};
function rangeText(month: number, lo: number, hi: number): string {
  const a = monthDay(month, lo);
  const b = monthDay(month, hi);
  if (lo === hi) return `${a.m}월 ${a.d}일`;
  return a.m === b.m ? `${a.m}월 ${a.d}~${b.d}일` : `${a.m}월 ${a.d}일~${b.m}월 ${b.d}일`;
}

/** 이 묶음의 규칙으로 계산한 해당 해의 시작일 */
export function slotStart(slot: Pick<SlotModel, "month" | "offset" | "anchor" | "weekday">, year: number): string {
  const base = dateFrom(year, slot.month, slot.offset);
  return slot.anchor === "weekday" && slot.weekday !== undefined ? nearestWeekday(base, slot.weekday) : base;
}

function buildSlot(month: number, occs: SlotOccurrence[], seriesDuration: number, lastYear: number): SlotModel {
  const occurrences = [...occs].sort((a, b) => (a.start < b.start ? -1 : 1));
  const count = occurrences.length;
  const offsets = occurrences.map((o) => o.offset);
  const offset = recentMedian(offsets);
  const spreadOffsets = plainMedian(offsets.map((o) => Math.abs(o - plainMedian(offsets))));

  const dowCounts = new Array(7).fill(0) as number[];
  for (const o of occurrences) dowCounts[weekdayOf(o.start)]++;
  const weekdayCount = Math.max(...dowCounts);
  // 시작 요일이 대부분 같고, 날짜는 해마다 달라야 요일 기준 (날짜가 늘 같으면 날짜 기준)
  const weekdayAnchored = count >= 2 && weekdayCount / count >= WEEKDAY_SHARE && spreadOffsets > 0;
  const weekday = weekdayAnchored ? dowCounts.indexOf(weekdayCount) : undefined;
  const anchor: SlotModel["anchor"] = weekdayAnchored ? "weekday" : "date";

  const exact = occurrences.filter((o) => !o.entry.endEstimated);
  const lens = (exact.length ? exact : occurrences).map((o) => diffDays(o.start, o.end) + 1);
  const durationDays = lens.length >= 2 || count === 1 ? Math.max(1, recentMedian(lens)) : seriesDuration;

  // 규칙과 실제의 차이 (날짜 기준이면 offset의 중앙 절대 편차와 같다)
  const rule = { month, offset, anchor, weekday };
  const residuals = occurrences.map((o) => Math.abs(diffDays(slotStart(rule, o.year), o.start)));
  const mad = plainMedian(residuals);

  const sample = Math.min(1, (count - 1) / 4);
  const spread = Math.exp(-mad / 3);
  const source = occurrences.reduce((s, o) => s + SOURCE_SCORE[o.entry.confidence], 0) / count;
  const confidence = Math.round((0.35 * sample + 0.45 * spread + 0.2 * source) * 100) / 100;

  const years = new Set(occurrences.map((o) => o.year)).size;
  const recent = years === count ? `최근 ${count}년` : `최근 ${count}회`;
  const lo = Math.min(...offsets);
  const hi = Math.max(...offsets);
  let explanation: string;
  let when: string;
  if (anchor === "weekday") {
    const w = WEEKDAY_KO[weekday!];
    explanation = `${recent} ${weekdayCount === count ? "모두" : `중 ${weekdayCount}번`} ${w}요일 시작, ${rangeText(month, lo, hi)} 사이`;
    when = `${rangeText(month, lo, hi)} ${w}요일`;
  } else {
    const same = offsets.filter((o) => o === offset).length;
    const md = mdText(month, offset);
    if (same === count) explanation = `${recent} 모두 ${md} 시작 (편차 0일)`;
    else if (same >= 2 && same * 2 > count) explanation = `${recent} 중 ${same}번 ${md} 시작 (${rangeText(month, lo, hi)} 사이)`;
    else explanation = `${recent} ${md} 전후 시작 (${rangeText(month, lo, hi)} 사이, 편차 ${Math.round(mad * 10) / 10}일)`;
    when = md;
  }

  const latestYear = Math.max(...occurrences.map((o) => o.year));
  return {
    month,
    occurrences,
    count,
    anchor,
    offset,
    ...(weekday !== undefined ? { weekday } : {}),
    weekdayCount,
    durationDays,
    mad,
    confidence,
    level: confidenceLevel(confidence),
    explanation,
    when,
    // 2번 이상 열렸고, 행사의 마지막 해 기준 1년 안에 열린 적이 있어야 앞으로도 열린다고 본다
    active: count >= 2 && latestYear >= lastYear - 1,
  };
}

/** 한 행사(같은 brandId·series)의 회차들로 규칙을 배운다. 회차가 2개 미만이거나 반복 시기가 없으면 null */
export function learnSeries(entries: HistoryEntry[]): SeriesModel | null {
  if (entries.length < 2) return null;
  const sorted = [...entries].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));

  // 1) 기준 달로 묶기. 달의 마지막 3일 시작은 다음 달 행사로 보되(5/31 → 6월 회차),
  //    다음 달에 같은 해 회차가 따로 있거나(매월 열리는 행사 등) 다음 달 회차들의 시작일과 멀면 원래 달에 둔다
  const natural = new Set(sorted.map((e) => `${e.start.slice(0, 7)}`));
  const placed = sorted.map((e) => {
    const [y, m, d] = e.start.split("-").map(Number);
    const own = { year: y, month: m, offset: d - 1 };
    const a = anchorOf(e.start);
    const shifted = a.month !== m && !natural.has(`${a.year}-${pad(a.month)}`);
    return { e, own, a: shifted ? a : own, shifted };
  });
  for (const p of placed) {
    if (!p.shifted) continue;
    const stay = placed.filter((q) => !q.shifted && q.a.month === p.a.month).map((q) => q.a.offset);
    if (stay.length && Math.abs(p.a.offset - plainMedian(stay)) > MERGE_DAYS) {
      p.a = p.own;
      p.shifted = false;
    }
  }
  const groups = new Map<number, SlotOccurrence[]>();
  for (const { e, a } of placed) {
    const list = groups.get(a.month) ?? [];
    list.push({ year: a.year, start: e.start, end: e.end, offset: a.offset, entry: e });
    groups.set(a.month, list);
  }

  // 2) 이웃 달 묶음 합치기: 같은 해가 겹치지 않고 시작일이 가까우면 큰 쪽으로
  let merged = true;
  while (merged) {
    merged = false;
    const months = [...groups.keys()].sort((a, b) => a - b);
    outer: for (const m of months) {
      const next = (m % 12) + 1;
      if (!groups.has(next) || next === m) continue;
      const A = groups.get(m)!;
      const B = groups.get(next)!;
      const [big, bigMonth, small] = B.length >= A.length ? [B, next, A] : [A, m, B];
      const center = plainMedian(big.map((o) => o.offset));
      const moved = small.map((o) => ({ ...o, ...offsetIn(o.start, bigMonth) }));
      const years = new Set(big.map((o) => o.year));
      if (moved.some((o) => years.has(o.year) || Math.abs(o.offset - center) > MERGE_DAYS)) continue;
      groups.set(bigMonth, [...big, ...moved]);
      groups.delete(bigMonth === m ? next : m);
      merged = true;
      break outer;
    }
  }

  const lens = sorted.filter((e) => !e.endEstimated);
  const seriesDuration = Math.max(1, recentMedian((lens.length ? lens : sorted).map((e) => diffDays(e.start, e.end) + 1)));
  const lastYear = Math.max(...[...groups.values()].flat().map((o) => o.year));
  const slots = [...groups.entries()]
    .map(([month, occs]) => buildSlot(month, occs, seriesDuration, lastYear))
    .filter((s) => s.active)
    .sort((a, b) => a.month - b.month);
  if (slots.length === 0) return null;

  const total = slots.reduce((s, x) => s + x.count, 0);
  const confidence = Math.round((slots.reduce((s, x) => s + x.confidence * x.count, 0) / total) * 100) / 100;
  const latest = sorted[sorted.length - 1];
  return {
    brandId: latest.brandId,
    series: latest.series,
    entries: sorted,
    n: sorted.length,
    slots,
    durationDays: seriesDuration,
    confidence,
    level: confidenceLevel(confidence),
    explanation: seriesExplanation(slots),
    sourceUrl: latest.sourceUrl,
  };
}

function seriesExplanation(slots: SlotModel[]): string {
  if (slots.length === 1) return slots[0].explanation;
  const months = slots.map((s) => s.month).join("·");
  if (slots.length >= 6) {
    const days = slots.flatMap((s) => s.occurrences.map((o) => Number(o.start.slice(8, 10))));
    return `연 ${slots.length}회 · 보통 매달 ${Math.round(plainMedian(days))}일 전후 시작`;
  }
  return `연 ${slots.length}회(${months}월) · ${slots.map((s) => s.when).join(", ")} 전후 시작`;
}

/** 과거 일정 전체를 행사별로 묶어 규칙을 배운다 (회차 2개 이상인 행사만) */
export function learnSeriesModels(history: HistoryEntry[]): SeriesModel[] {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of history) {
    const k = seriesKey(e.brandId, e.series);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const out: SeriesModel[] = [];
  for (const list of groups.values()) {
    const m = learnSeries(list);
    if (m) out.push(m);
  }
  return out.sort((a, b) => a.brandId.localeCompare(b.brandId) || a.series.localeCompare(b.series));
}

export interface PredictedOccurrence {
  brandId: string;
  series: string;
  start: string;
  end: string;
  slot: SlotModel;
}

/**
 * from~until 사이에 시작할 것으로 보이는 회차 (시작일 순).
 * 마지막으로 열린 지 3년이 넘은 시기는 없어진 것으로 보고 예측하지 않는다.
 */
export function seriesOccurrences(model: SeriesModel, from: string, until: string): PredictedOccurrence[] {
  const y0 = Number(from.slice(0, 4)) - 1;
  const y1 = Number(until.slice(0, 4)) + 1;
  const out: PredictedOccurrence[] = [];
  for (const slot of model.slots) {
    const latestYear = Math.max(...slot.occurrences.map((o) => o.year));
    for (let y = y0; y <= y1; y++) {
      if (y - latestYear > 3) continue;
      const start = slotStart(slot, y);
      if (start < from || start > until) continue;
      out.push({ brandId: model.brandId, series: model.series, start, end: addDays(start, slot.durationDays - 1), slot });
    }
  }
  return out.sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** 오늘 이후(오늘 포함) 가장 먼저 시작할 것으로 보이는 회차 */
export function nextPredicted(model: SeriesModel, today: string): PredictedOccurrence | null {
  return seriesOccurrences(model, today, addDays(today, 800))[0] ?? null;
}

type Known = Pick<SaleEvent, "brandId" | "start" | "end"> & { title?: string };

/**
 * 같은 브랜드에 기간이 겹치거나 시작일이 가까운 일정이 이미 있는지.
 * title과 같은 브랜드의 행사 이름 목록(names)을 주면, 다른 행사로 보이는 일정(예: 올영세일 예측 vs 올영데이)은 무시한다.
 */
export function covered(brandId: string, start: string, end: string, events: Known[], title?: string, names: string[] = []): boolean {
  const own = title ? norm(title) : "";
  const others = names.map(norm).filter((n) => n && n !== own);
  return events.some((e) => {
    if (e.brandId !== brandId) return false;
    if (own && e.title) {
      const t = norm(e.title);
      if (!t.includes(own) && others.some((n) => t.includes(n))) return false;
    }
    return (e.start <= end && e.end >= start) || Math.abs(diffDays(e.start, start)) <= NEAR_DAYS;
  });
}

/** 브랜드별 행사 이름 목록 (covered의 names용) */
export function seriesNamesByBrand(models: Pick<SeriesModel, "brandId" | "series">[], extra: { brandId: string; title: string }[] = []): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const x of [...models.map((m) => ({ brandId: m.brandId, title: m.series })), ...extra]) {
    const list = map.get(x.brandId) ?? [];
    if (!list.includes(x.title)) list.push(x.title);
    map.set(x.brandId, list);
  }
  return map;
}

/**
 * 과거 일정 규칙으로 today ~ until 사이의 "예상" 일정을 만든다.
 * 이미 있는 일정(같은 행사로 보이는 것)과 겹치면 만들지 않는다. known에 새 예측을 계속 더한다.
 */
export function predictFromHistory(
  models: SeriesModel[],
  known: Known[],
  today: string,
  until: string,
  now: string,
  names: Map<string, string[]> = seriesNamesByBrand(models),
): Omit<SaleEvent, "id">[] {
  const out: Omit<SaleEvent, "id">[] = [];
  for (const m of models) {
    // 과거 기록 중 아직 안 끝난 회차(조사로 이미 알려진 일정)도 겹침 판단에 넣는다
    for (const e of m.entries) if (e.end >= today) known.push({ brandId: e.brandId, start: e.start, end: e.end, title: e.series });
  }
  for (const m of models) {
    for (const o of seriesOccurrences(m, today, until)) {
      if (covered(m.brandId, o.start, o.end, known, m.series, names.get(m.brandId))) continue;
      const e: Omit<SaleEvent, "id"> = {
        brandId: m.brandId,
        title: m.series,
        start: o.start,
        end: o.end,
        status: "expected",
        origin: "pattern",
        summary: o.slot.explanation,
        sourceUrl: m.sourceUrl,
        verifiedAt: now,
      };
      known.push(e);
      out.push(e);
    }
  }
  return out;
}

export interface BacktestCase {
  year: number;
  actual: string;
  predicted: string | null;
  /** 예측 - 실제 (일). 예측이 없으면 null */
  error: number | null;
  /** earlier = 그 해 이전 기록만으로 학습, loo = 그 회차만 뺀 나머지로 학습 */
  mode: "earlier" | "loo";
}

export interface BacktestSeries {
  brandId: string;
  series: string;
  n: number;
  cases: BacktestCase[];
  mae: number;
  max: number;
  missed: number;
}

export interface BacktestResult {
  series: BacktestSeries[];
  cases: number;
  missed: number;
  mae: number;
  max: number;
}

/**
 * 백테스트: 회차가 3개 이상인 행사마다 한 회차씩 가리고 나머지로 배워 시작일을 맞혀 본다.
 * 그 회차보다 이전 해 기록이 2년치 이상 있으면 이전 해만으로 학습하고(실제 예측과 같은 조건),
 * 아니면 그 회차만 뺀 나머지 전부로 학습한다 (leave-one-out).
 */
export function backtestHistory(history: HistoryEntry[]): BacktestResult {
  const groups = new Map<string, HistoryEntry[]>();
  for (const e of history) {
    const k = seriesKey(e.brandId, e.series);
    groups.set(k, [...(groups.get(k) ?? []), e]);
  }
  const series: BacktestSeries[] = [];
  for (const list of groups.values()) {
    if (list.length < 3) continue;
    const sorted = [...list].sort((a, b) => (a.start < b.start ? -1 : 1));
    const cases: BacktestCase[] = [];
    for (const target of sorted) {
      const y = anchorOf(target.start).year;
      const earlier = sorted.filter((e) => e !== target && anchorOf(e.start).year < y);
      const useEarlier = new Set(earlier.map((e) => anchorOf(e.start).year)).size >= 2;
      const train = useEarlier ? earlier : sorted.filter((e) => e !== target);
      const model = learnSeries(train);
      // 실제 시작일 앞뒤 MATCH_DAYS 안의 예측만 같은 회차로 본다 (매월 행사의 이웃 달 예측으로 맞힌 셈 치지 않음)
      const cands = model ? seriesOccurrences(model, addDays(target.start, -MATCH_DAYS), addDays(target.start, MATCH_DAYS)) : [];
      let best: PredictedOccurrence | null = null;
      for (const c of cands) if (!best || Math.abs(diffDays(target.start, c.start)) < Math.abs(diffDays(target.start, best.start))) best = c;
      cases.push({
        year: y,
        actual: target.start,
        predicted: best?.start ?? null,
        error: best ? diffDays(target.start, best.start) : null,
        mode: useEarlier ? "earlier" : "loo",
      });
    }
    const errs = cases.filter((c) => c.error !== null).map((c) => Math.abs(c.error!));
    series.push({
      brandId: sorted[0].brandId,
      series: sorted[0].series,
      n: sorted.length,
      cases,
      mae: errs.length ? errs.reduce((a, b) => a + b, 0) / errs.length : 0,
      max: errs.length ? Math.max(...errs) : 0,
      missed: cases.length - errs.length,
    });
  }
  const all = series.flatMap((s) => s.cases.filter((c) => c.error !== null).map((c) => Math.abs(c.error!)));
  return {
    series: series.sort((a, b) => a.brandId.localeCompare(b.brandId) || a.series.localeCompare(b.series)),
    cases: all.length,
    missed: series.reduce((s, x) => s + x.missed, 0),
    mae: all.length ? all.reduce((a, b) => a + b, 0) / all.length : 0,
    max: all.length ? Math.max(...all) : 0,
  };
}
