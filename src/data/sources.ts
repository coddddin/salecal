import type { Source } from "./types";

/**
 * 기본 감시 목록. Steam은 공식 일정 페이지가 있어 바로 켠다.
 * 나머지는 홈페이지로 시작하고 꺼 둔다 — 관리자가 실제 이벤트/공지 페이지 주소로 바꾼 뒤 켜야
 * 쿠폰 유효기간 같은 엉뚱한 날짜가 들어오지 않는다.
 */
export const DEFAULT_SOURCES: Omit<Source, "id">[] = [
  { brandId: "steam", url: "https://partner.steamgames.com/doc/marketing/upcoming_events?l=english", official: true, enabled: true },
  { brandId: "oliveyoung", url: "https://www.oliveyoung.co.kr", official: true, enabled: false },
  { brandId: "musinsa", url: "https://www.musinsa.com", official: true, enabled: false },
  { brandId: "29cm", url: "https://www.29cm.co.kr", official: true, enabled: false },
  { brandId: "coupang", url: "https://www.coupang.com", official: true, enabled: false },
  { brandId: "11st", url: "https://www.11st.co.kr", official: true, enabled: false },
  { brandId: "gmarket", url: "https://www.gmarket.co.kr", official: true, enabled: false },
  { brandId: "ohou", url: "https://ohou.se", official: true, enabled: false },
  { brandId: "kurly", url: "https://www.kurly.com", official: true, enabled: false },
];
