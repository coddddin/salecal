import type { SaleEvent } from "./types";

/**
 * ⚠️ 예시(시드) 데이터: 화면 개발용으로 만든 가상의 일정이며 실제 발표된 일정이 아님.
 * 실제 서비스에서는 Firestore `events` 컬렉션에서 읽어온다 (src/lib/events-repo.ts).
 */
const V = "2026-12-01T09:00:00+09:00";

export const SEED_EVENTS: SaleEvent[] = [
  { id: "oy-dec", brandId: "oliveyoung", title: "올영세일 (겨울)", start: "2026-12-01", end: "2026-12-07", status: "expected", summary: "분기별 정기 세일 패턴 기반 예상 일정", sourceUrl: "https://www.oliveyoung.co.kr", verifiedAt: V, sample: true },
  { id: "msn-winter", brandId: "musinsa", title: "무진장 겨울 블랙프라이데이", start: "2026-12-10", end: "2026-12-21", status: "expected", summary: "여름·겨울 정기 행사 패턴 기반 예상 일정", sourceUrl: "https://www.musinsa.com", verifiedAt: V, sample: true },
  { id: "29cm-ys", brandId: "29cm", title: "29CM 이구위크 연말", start: "2026-12-14", end: "2026-12-20", status: "expected", sourceUrl: "https://www.29cm.co.kr", verifiedAt: V, sample: true },
  { id: "cp-xmas", brandId: "coupang", title: "쿠팡 크리스마스 기획전", start: "2026-12-15", end: "2026-12-25", status: "expected", sourceUrl: "https://www.coupang.com", verifiedAt: V, sample: true },
  { id: "11st-1111", brandId: "11st", title: "그랜드 십일절", start: "2026-11-01", end: "2026-11-11", status: "expected", sourceUrl: "https://www.11st.co.kr", verifiedAt: V, sample: true },
  { id: "11st-dec", brandId: "11st", title: "십일절 연말 앵콜", start: "2026-12-11", end: "2026-12-11", status: "expected", sourceUrl: "https://www.11st.co.kr", verifiedAt: V, sample: true },
  { id: "gm-bigsmile", brandId: "gmarket", title: "빅스마일데이 연말", start: "2026-11-28", end: "2026-12-04", status: "expected", sourceUrl: "https://www.gmarket.co.kr", verifiedAt: V, sample: true },
  { id: "steam-autumn", brandId: "steam", title: "Steam 가을 할인", start: "2026-11-25", end: "2026-12-02", status: "expected", summary: "매년 11월 말 추수감사절 주간 패턴", sourceUrl: "https://store.steampowered.com", verifiedAt: V, sample: true },
  { id: "steam-winter", brandId: "steam", title: "Steam 겨울 할인", start: "2026-12-17", end: "2027-01-03", status: "expected", summary: "매년 12월 셋째 주 시작 패턴", sourceUrl: "https://store.steampowered.com", verifiedAt: V, sample: true },
  { id: "ohou-dec", brandId: "ohou", title: "오늘의집 연말 홈파티 세일", start: "2026-12-05", end: "2026-12-12", status: "expected", sourceUrl: "https://ohou.se", verifiedAt: V, sample: true },
  { id: "kurly-dec", brandId: "kurly", title: "컬리 연말 장보기 위크", start: "2026-12-22", end: "2026-12-31", status: "expected", sourceUrl: "https://www.kurly.com", verifiedAt: V, sample: true },
  { id: "oy-mar", brandId: "oliveyoung", title: "올영세일 (봄)", start: "2027-03-01", end: "2027-03-07", status: "expected", sourceUrl: "https://www.oliveyoung.co.kr", verifiedAt: V, sample: true },
  { id: "cp-newyear", brandId: "coupang", title: "쿠팡 설 선물 기획전", start: "2027-01-18", end: "2027-02-03", status: "expected", sourceUrl: "https://www.coupang.com", verifiedAt: V, sample: true },
  { id: "msn-jan", brandId: "musinsa", title: "무신사 신년 클리어런스", start: "2027-01-02", end: "2027-01-08", status: "expected", sourceUrl: "https://www.musinsa.com", verifiedAt: V, sample: true },
];
