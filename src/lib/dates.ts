/** 모든 날짜는 "YYYY-MM-DD" 문자열로 다뤄 시간대 문제를 피한다 (Asia/Seoul 기준). */

export function todayKST(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(now);
}

export function parse(d: string): Date {
  const [y, m, day] = d.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, day));
}

export function fmt(d: Date): string {
  return d.toISOString().slice(0, 10);
}

export function addDays(d: string, n: number): string {
  const x = parse(d);
  x.setUTCDate(x.getUTCDate() + n);
  return fmt(x);
}

export function diffDays(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
}

export function dayOfWeek(d: string): number {
  return parse(d).getUTCDay();
}

export function monthKey(d: string): string {
  return d.slice(0, 7);
}

export function shiftMonth(month: string, n: number): string {
  const [y, m] = month.split("-").map(Number);
  const x = new Date(Date.UTC(y, m - 1 + n, 1));
  return fmt(x).slice(0, 7);
}

const WD = ["일", "월", "화", "수", "목", "금", "토"];

export function label(d: string, today = todayKST()): string {
  const x = parse(d);
  const base = `${x.getUTCMonth() + 1}/${x.getUTCDate()}(${WD[x.getUTCDay()]})`;
  // 올해가 아닌 날짜는 연도를 붙여 내년·작년 일정과 헷갈리지 않게 한다
  return x.getUTCFullYear() === Number(today.slice(0, 4)) ? base : `${x.getUTCFullYear()}년 ${base}`;
}

export function rangeLabel(start: string, end: string, today = todayKST()): string {
  if (start === end) return label(start, today);
  // 같은 해끼리면 연도는 시작 쪽에만 한 번 붙는다 (label이 알아서 붙임)
  if (start.slice(0, 4) === end.slice(0, 4)) {
    const endLabel = label(end, start); // 시작과 같은 해로 취급해 연도 생략
    return `${label(start, today)} – ${endLabel}`;
  }
  return `${label(start, today)} – ${label(end, today)}`;
}
