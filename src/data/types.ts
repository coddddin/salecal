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
  /**
   * 기사에서 이 브랜드를 가리키는 이름들 (예: G마켓 → ["G마켓", "지마켓", "Gmarket"]). 첫 번째가 대표 이름.
   * 새 행사 찾기(discover)에서 브랜드 언급 판정과 행사명 앞 브랜드명 제거에 쓴다
   */
  aliases?: string[];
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
  /** 할인 정보 한 줄 (예: "최대 70%", "최대 80% · 장바구니 쿠폰 10%"). 수집기가 공지·기사에서 뽑거나 관리자가 입력 */
  discount?: string;
  sourceUrl: string;
  /** 마지막으로 사람이/수집기가 출처를 확인한 시각 (ISO) */
  verifiedAt: string;
  /** 개발용 예시 데이터 표시. 실제 일정에는 넣지 않는다. */
  sample?: boolean;
  /** manual = 관리자 입력, auto = 수집기 자동 등록, pattern = 반복 패턴으로 만든 예상 일정, history = 과거 기록(src/data/history)에서 옮긴 지난 일정 */
  origin?: "manual" | "auto" | "pattern" | "history";
  /** "정보가 틀려요" 신고 수 (수집기가 집계) */
  reportCount?: number;
  /**
   * 관리자가 확인하고 "그대로 보이기"로 처리한 신고 수. 수집기는 이 수를 뺀 새 신고만 세어 숨긴다
   * (신고 몇 건으로 남의 일정을 계속 숨기지 못하게)
   */
  reportsReviewed?: number;
  /** 뉴스 근거가 연속으로 안 보인 실행 횟수 (검색 결과가 실행마다 들쭉날쭉해서 바로 숨기지 않기 위함) */
  missedRuns?: number;
  /** 숨김 (달력에 안 보임) */
  hidden?: boolean;
  /**
   * 숨긴 이유: reports = 신고 누적(신고가 줄면 다시 보임), cancelled = 주최 측 취소·연기,
   * unsupported = 뉴스로 자동 등록했지만 아직 최근인 기사들이 더는 이 날짜를 뒷받침하지 않음
   * (잘못 읽은 날짜 등. 다시 믿을 만한 보도가 나오면 수집기가 되살린다)
   */
  hiddenReason?: "reports" | "cancelled" | "unsupported" | "superseded";
  /**
   * 등록·확인 근거: news = 뉴스·RSS 보도 합의, page = 공식 공지·뉴스룸 페이지,
   * report = 이용자 제보를 관리자가 근거 링크로 확인해 승인 (Firestore `saleReports`). 뒤에 뉴스가 뒷받침하면 수집기가 news로 올린다
   */
  basis?: "news" | "page" | "report";
  /** 뉴스 근거일 때, 이 일정을 뒷받침한 가장 최근 기사 날짜 (YYYY-MM-DD) */
  evidenceDate?: string;
}

/** 수집기가 감시하는 곳. Firestore `sources/{id}` */
export interface Source {
  id: string;
  brandId: string;
  /**
   * page = 공지·이벤트 페이지(기본), news = 뉴스 검색, rss = RSS 피드(커뮤니티·블로그·보도자료),
   * discover = 새 행사 찾기 (브랜드 이름으로 뉴스를 검색해 아직 모르는 행사 이름을 찾는다. eventName 없음)
   * community = 커뮤니티 게시판 (핫딜 등). 조기 경보용 단서로만 쓰고 혼자서는 확정하지 않는다.
   *   brandId는 COMMUNITY_BRAND_ID("community"): 글 제목에서 브랜드를 찾는다
   * listing = 공식몰 기획전·이벤트 목록. 카드(제목·기간·링크)에서 아직 모르는 행사 이름을 찾는다.
   *   공식 도메인 + 세일 이름 + 기간 명시면 basis "page"로 등록, 애매하면 승인 대기
   */
  kind?: "page" | "news" | "rss" | "discover" | "community" | "listing";
  /** community: 사이트 표시 이름 (예: "뽐뿌"). 승인 대기 사유 "커뮤니티 단서 · 뽐뿌 2건"에 쓴다 */
  site?: string;
  /** community: RSS가 아닌 목록 페이지에서 글 링크로 볼 주소 모양 (정규식 문자열, 예: "/service/board/jirum/\\d+") */
  postPattern?: string;
  /** 관리자 참고 메모 (예: 꺼 둔 이유) */
  note?: string;
  /** page: 공지·이벤트 목록 페이지 / news: 브랜드 홈페이지(표시용) / rss: 피드 주소 / community: 게시판 RSS 또는 목록 주소 */
  url: string;
  /**
   * news·rss: 검색어 (예: "올영세일") — 글 제목·요약에 이 말이 있어야 사용
   * page + follow: 목록에서 이 말이 들어간 글만 열어 본다
   */
  query?: string;
  /** page: 목록 페이지(뉴스룸 등)에서 query가 들어간 글을 열어 본문에서 기간을 찾는다 */
  follow?: boolean;
  /** news: 달력에 보일 행사명 (예: "올영세일") */
  eventName?: string;
  /** page: 자바스크립트로 그리는 페이지면 실제 브라우저로 연다 */
  render?: boolean;
  /** 본문 중 감시할 영역 (CSS 선택자, 선택) */
  selector?: string;
  /** listing: 행사 카드 하나의 CSS 선택자 (선택, 없으면 일반 규칙으로 카드를 찾는다) */
  cardSelector?: string;
  /** 브랜드 공식 채널이면 true → 자동 등록 허용 */
  official: boolean;
  enabled: boolean;
  lastCheckedAt?: string;
  lastChangedAt?: string;
  lastHash?: string;
  lastError?: string;
  /** 마지막 실행 결과 요약 (예: "기사 23건 → 일치 8건 → 기간 2개") */
  lastResult?: string;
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

/**
 * 반복되는 정기 세일. 이 규칙으로 앞으로 몇 달치 "예상" 일정을 미리 만든다.
 * Firestore `patterns/{id}`
 */
export interface Pattern {
  id: string;
  brandId: string;
  title: string;
  /** 열리는 달 (1~12) */
  months: number[];
  /** 시작일 (매월 며칠). weekday가 있으면 이 날짜에 가장 가까운 그 요일 */
  startDay: number;
  /**
   * 시작 요일 (0=일 ~ 6=토). 날짜가 아니라 요일에 맞춰 여는 행사용.
   * 예: 무진장은 해마다 날짜는 달라도 일요일에 시작 → startDay 20, weekday 0
   */
  weekday?: number;
  /** 진행 일수 */
  days: number;
  enabled: boolean;
  /** 근거 링크 (기사, 공식 공지 등). 예상 일정의 출처로 표시 */
  sourceUrl: string;
  /** 수집기가 반복을 발견해 제안한 패턴 (꺼진 채로 만들어지고, 관리자가 켜면 사용) */
  suggested?: boolean;
}

/**
 * 사용자의 사이트 추가 요청. Firestore `siteRequests/{host}`
 * 누가 요청했는지는 공개하지 않도록 `siteRequests/{host}/votes/{uid}`에 따로 두고,
 * votes 수는 수집기가 집계한다.
 */
export interface SiteRequest {
  id: string;
  url: string;
  host: string;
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
