/**
 * 일정 공유 문구·주소. Next.js·브라우저에 의존하지 않는 순수 함수 (테스트용).
 */
import type { SaleEvent } from "../data/types";
import { diffDays, rangeLabel } from "./dates";
import { displayTitle } from "./display";

/** 일정 하나의 공유 페이지 경로 (미리보기 카드가 이 일정으로 나온다) */
export function eventPath(id: string): string {
  return `/e/${encodeURIComponent(id)}`;
}

/** "브랜드 행사명" (행사명에 브랜드가 이미 있으면 그대로) */
export function eventHeadline(e: Pick<SaleEvent, "title">, brandName: string | undefined): string {
  const title = displayTitle(e.title);
  return brandName && !title.includes(brandName) ? `${brandName} ${title}` : title;
}

/** 오늘 기준 한 줄 상태: "오늘 시작", "D-3", "진행 중 · 2일 남음", "오늘 마감", "종료" */
export function timingText(e: Pick<SaleEvent, "start" | "end">, today: string): string {
  if (today > e.end) return "종료";
  if (today >= e.start) {
    const left = diffDays(today, e.end);
    return left === 0 ? "오늘 마감" : `진행 중 · ${left}일 남음`;
  }
  const until = diffDays(today, e.start);
  return until === 0 ? "오늘 시작" : `D-${until}`;
}

export interface ShareContent {
  title: string;
  text: string;
  /** 사이트 기준 경로 */
  path: string;
}

/** 공유 시트·카카오톡에 넣을 문구 */
export function shareContent(e: SaleEvent, brandName: string | undefined, today: string): ShareContent {
  const headline = eventHeadline(e, brandName);
  const parts = [
    `${rangeLabel(e.start, e.end, today)} (${timingText(e, today)})`,
    e.discount,
    e.status === "expected" ? "지난 일정으로 본 예상 날짜예요" : undefined,
  ].filter(Boolean);
  return { title: e.status === "expected" ? `[예상] ${headline}` : headline, text: parts.join(" · "), path: eventPath(e.id) };
}
