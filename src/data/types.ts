export type CategoryId = "beauty" | "fashion" | "marketplace" | "game" | "living" | "food";

export type EventStatus = "confirmed" | "expected";

export interface Category {
  id: CategoryId;
  label: string;
}

export interface Brand {
  id: string;
  name: string;
  category: CategoryId;
  url: string;
}

/**
 * 하나의 세일/이벤트. 날짜는 Asia/Seoul 기준 "YYYY-MM-DD", 종료일 포함.
 * Firestore `events/{id}` 문서와 같은 모양.
 */
export interface SaleEvent {
  id: string;
  brandId: string;
  title: string;
  start: string;
  end: string;
  /** confirmed = 공식 발표 확인, expected = 과거 주기 기반 예측 */
  status: EventStatus;
  summary?: string;
  sourceUrl: string;
  /** 마지막으로 사람이/수집기가 출처를 확인한 시각 (ISO) */
  verifiedAt: string;
  /** 개발용 예시 데이터 표시. 실제 일정에는 넣지 않는다. */
  sample?: boolean;
}
