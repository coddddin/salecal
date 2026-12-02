import type { Pattern, SaleEvent } from "../src/data/types";
import { addDays, diffDays } from "../src/lib/dates";

export const HORIZON_DAYS = 120;
const NEAR_DAYS = 10;

/** 같은 브랜드에 기간이 겹치거나 시작일이 가까운 일정이 이미 있는지 */
function covered(brandId: string, start: string, end: string, events: Pick<SaleEvent, "brandId" | "start" | "end">[]): boolean {
  return events.some(
    (e) => e.brandId === brandId && ((e.start <= end && e.end >= start) || Math.abs(diffDays(e.start, start)) <= NEAR_DAYS),
  );
}

/** 기준일에 가장 가까운 해당 요일 (앞뒤 3일 이내) */
export function nearestWeekday(date: string, weekday: number): string {
  const dow = new Date(`${date}T00:00:00Z`).getUTCDay();
  let diff = (weekday - dow + 7) % 7; // 0~6일 뒤
  if (diff > 3) diff -= 7; // 3일 넘게 뒤면 앞쪽 요일로
  return addDays(date, diff);
}

function addYears(d: string, n: number): string {
  const [y, m, day] = d.split("-").map(Number);
  // 2/29 → 다음 해 2/28
  const last = new Date(Date.UTC(y + n, m, 0)).getUTCDate();
  return `${y + n}-${String(m).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
}

/**
 * 앞으로 HORIZON_DAYS 안에 열릴 것으로 보이는 "예상" 일정을 만든다.
 * 1) 관리자가 정한 반복 패턴 (예: 올영세일 3·6·9·12월)
 * 2) 작년에 실제로 확정됐던 일정의 1년 뒤
 * 이미 비슷한 일정이 있으면 만들지 않는다.
 */
export function predictEvents(patterns: Pattern[], events: SaleEvent[], today: string, now: string): Omit<SaleEvent, "id">[] {
  const until = addDays(today, HORIZON_DAYS);
  const known: Pick<SaleEvent, "brandId" | "start" | "end">[] = [...events];
  const out: Omit<SaleEvent, "id">[] = [];

  const add = (e: Omit<SaleEvent, "id">) => {
    if (e.start < today || e.start > until || covered(e.brandId, e.start, e.end, known)) return;
    known.push(e);
    out.push(e);
  };

  for (const p of patterns.filter((p) => p.enabled)) {
    const [ty, tm] = today.split("-").map(Number);
    for (let k = 0; k <= Math.ceil(HORIZON_DAYS / 28); k++) {
      const m0 = tm - 1 + k;
      const y = ty + Math.floor(m0 / 12);
      const m = (m0 % 12) + 1;
      if (!p.months.includes(m)) continue;
      const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
      let start = `${y}-${String(m).padStart(2, "0")}-${String(Math.min(p.startDay, lastDay)).padStart(2, "0")}`;
      if (p.weekday !== undefined) start = nearestWeekday(start, p.weekday);
      add({
        brandId: p.brandId,
        title: p.title,
        start,
        end: addDays(start, Math.max(1, p.days) - 1),
        status: "expected",
        origin: "pattern",
        summary: "정기 세일 주기로 예상한 날짜예요. 공식 발표가 나오면 확정으로 바뀌어요.",
        sourceUrl: p.sourceUrl,
        verifiedAt: now,
      });
    }
  }

  // 작년 실제 일정 → 올해 예상 (예시 데이터와 예상 일정은 근거로 쓰지 않음)
  const lastYear = events.filter((e) => e.status === "confirmed" && !e.sample && e.origin !== "pattern" && !e.hidden);
  for (const e of lastYear) {
    // 1년 뒤 같은 날짜 대신 같은 요일 (예: 일요일 시작 행사는 내년에도 일요일)
    const dow = new Date(`${e.start}T00:00:00Z`).getUTCDay();
    const start = nearestWeekday(addYears(e.start, 1), dow);
    const len = diffDays(e.start, e.end);
    add({
      brandId: e.brandId,
      title: e.title,
      start,
      end: addDays(start, len),
      status: "expected",
      origin: "pattern",
      summary: `작년 일정(${e.start.slice(5).replace("-", ".")}~${e.end.slice(5).replace("-", ".")})을 기준으로 예상한 날짜예요.`,
      sourceUrl: e.sourceUrl,
      verifiedAt: now,
    });
  }
  return out;
}
