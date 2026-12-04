import type { EventStatus } from "@/data/types";

export interface EventDraft {
  brandId: string;
  title: string;
  start: string;
  end: string;
  status: EventStatus;
  summary: string;
  /** 할인 정보 한 줄 (선택). 예: "최대 70%" */
  discount: string;
  sourceUrl: string;
}

export const DISCOUNT_MAX = 40;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

/** 필드별 오류 메시지. 비어 있으면 통과. */
export function validateEvent(d: EventDraft, brandIds: ReadonlySet<string>): Partial<Record<keyof EventDraft, string>> {
  const e: Partial<Record<keyof EventDraft, string>> = {};
  if (!brandIds.has(d.brandId)) e.brandId = "브랜드를 골라 주세요.";
  if (!d.title.trim()) e.title = "행사명을 입력해 주세요.";
  else if (d.title.length > 60) e.title = "60자 이내로 써 주세요.";
  if (!DATE.test(d.start)) e.start = "시작일을 골라 주세요.";
  if (!DATE.test(d.end)) e.end = "종료일을 골라 주세요.";
  else if (DATE.test(d.start) && d.end < d.start) e.end = "종료일이 시작일보다 빨라요.";
  if (d.status !== "confirmed" && d.status !== "expected") e.status = "상태를 골라 주세요.";
  try {
    const u = new URL(d.sourceUrl);
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
  } catch {
    e.sourceUrl = "http(s)로 시작하는 출처 주소를 넣어 주세요.";
  }
  if (d.summary.length > 200) e.summary = "200자 이내로 써 주세요.";
  if (d.discount.trim().length > DISCOUNT_MAX) e.discount = `${DISCOUNT_MAX}자 이내로 써 주세요.`;
  return e;
}
