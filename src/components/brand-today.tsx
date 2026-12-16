"use client";

import { buyJudgment } from "@/lib/buy-judgment";
import { diffDays } from "@/lib/dates";
import { useToday } from "./use-today";

/** 히어로 D-day: 캐시된 서버 날짜가 아니라 실제 오늘(KST) 기준으로 표시 */
export function DdayText({ start, end, serverToday }: { start: string; end: string; serverToday: string }) {
  const today = useToday(serverToday);
  let text: string;
  if (start <= today && end >= today) {
    const left = diffDays(today, end);
    text = left === 0 ? "진행 중 · 오늘 종료" : `진행 중 · D-${left} 종료`;
  } else {
    const until = diffDays(today, start);
    text = until <= 0 ? "오늘 시작" : `D-${until}`;
  }
  return <span className="text-xs font-semibold">{text}</span>;
}

/** "지금 사도 될까" 카드: 남은 날수를 실제 오늘(KST) 기준으로 다시 계산 */
export function BuyJudgmentCard({
  serverToday,
  next,
  pastDiscounts,
  historyCount,
}: {
  serverToday: string;
  next: { title: string; start: string; end: string; expected: boolean; discount?: string } | null;
  pastDiscounts: (string | undefined)[];
  historyCount: number;
}) {
  const today = useToday(serverToday);
  const judgment = buyJudgment({ today, next, pastDiscounts, historyCount });
  if (!judgment) return null;
  return (
    <section aria-labelledby="buy-now" className="mt-4 rounded-2xl border bg-surface p-4 sm:p-5">
      <h2 id="buy-now" className="text-sm font-semibold text-muted">
        지금 사도 될까?
      </h2>
      <p className="mt-1.5 text-lg font-bold leading-tight">{judgment.verdict}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted">{judgment.reason}</p>
    </section>
  );
}
