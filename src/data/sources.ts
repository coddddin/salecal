import type { Pattern, Source } from "./types";

type NewSource = Omit<Source, "id">;

const news = (brandId: string, url: string, query: string): NewSource => ({
  brandId,
  kind: "news",
  url,
  query,
  eventName: query,
  official: false, // 뉴스는 언론사 2곳 이상이 같은 날짜를 보도해야 자동 등록
  enabled: true,
});

/**
 * 기본 감시 목록.
 * - Steam: 공식 일정 페이지가 있어 바로 사용
 * - 쇼핑몰: 대표 정기 세일 이름으로 뉴스 검색 (보도자료로 미리 발표되는 경우가 많음)
 * - 쇼핑몰 홈페이지: 꺼 둠. 이벤트·공지 목록 페이지 주소로 바꾼 뒤 켜야 쿠폰 기간 같은 잡음이 안 들어옴
 * 행사 이름은 관리자 화면에서 확인·수정할 것.
 */
export const DEFAULT_SOURCES: NewSource[] = [
  { brandId: "steam", url: "https://partner.steamgames.com/doc/marketing/upcoming_events?l=english", official: true, enabled: true },
  news("oliveyoung", "https://www.oliveyoung.co.kr", "올영세일"),
  news("musinsa", "https://www.musinsa.com", "무진장"),
  news("29cm", "https://www.29cm.co.kr", "이구위크"),
  news("11st", "https://www.11st.co.kr", "십일절"),
  news("gmarket", "https://www.gmarket.co.kr", "빅스마일데이"),
  { brandId: "coupang", url: "https://www.coupang.com", official: true, enabled: false },
  { brandId: "ohou", url: "https://ohou.se", official: true, enabled: false },
  { brandId: "kurly", url: "https://www.kurly.com", official: true, enabled: false },
];

/** 기본 반복 패턴. 근거가 확인된 것만 넣는다. */
export const DEFAULT_PATTERNS: Omit<Pattern, "id">[] = [
  {
    brandId: "oliveyoung",
    title: "올영세일",
    months: [3, 6, 9, 12],
    startDay: 1,
    days: 7,
    enabled: true,
    // 경향신문: 올영세일은 연 4회(3·6·9·12월) 열리는 정기 할인 행사
    sourceUrl: "https://www.khan.co.kr/article/202602271508011/",
  },
];
