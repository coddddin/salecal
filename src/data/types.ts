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
  /** manual = 관리자 입력, auto = 수집기 자동 등록 */
  origin?: "manual" | "auto";
  /** "정보가 틀려요" 신고 수 (수집기가 집계) */
  reportCount?: number;
  /** 신고가 쌓이면 숨김 */
  hidden?: boolean;
}

/** 수집기가 감시하는 페이지. Firestore `sources/{id}` */
export interface Source {
  id: string;
  brandId: string;
  /** 공지·이벤트 목록 페이지 주소 */
  url: string;
  /** 본문 중 감시할 영역 (CSS 선택자, 선택) */
  selector?: string;
  /** 브랜드 공식 채널이면 true → 자동 등록 허용 */
  official: boolean;
  enabled: boolean;
  lastCheckedAt?: string;
  lastChangedAt?: string;
  lastHash?: string;
  lastError?: string;
}

/** 자동 등록하기엔 애매해서 관리자 확인이 필요한 후보. Firestore `candidates/{id}` */
export interface Candidate {
  id: string;
  sourceId: string;
  sourceUrl: string;
  brandId: string;
  title: string;
  start: string;
  end: string;
  snippet: string;
  reason: string;
  /** 비슷한 기존 일정 (있으면) */
  relatedEventId?: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string;
}

/** 사용자의 사이트 추가 요청. Firestore `siteRequests/{host}` */
export interface SiteRequest {
  id: string;
  url: string;
  host: string;
  voters: string[];
  votes: number;
  status: "pending" | "ready" | "failed" | "approved" | "rejected";
  createdAt: string;
  test?: {
    at: string;
    robotsAllowed: boolean;
    pages: { url: string; found: number; sample?: string }[];
    error?: string;
  };
}
