import type { HistoryEntry } from "../../src/data/history/types";
import { addDays } from "../../src/lib/dates";

/** 테스트용 과거 기록 (실제 조사 자료와 무관한 가상 데이터) */
const h = (brandId: string, series: string, start: string, days: number, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  brandId,
  series,
  start,
  end: addDays(start, days - 1),
  sourceUrl: `https://news.example/${brandId}/${start}`,
  confidence: "official",
  ...extra,
});

/** 날짜 기준: 해마다 11/1 시작 */
export const DATE_ANCHORED = ["2022-11-01", "2023-11-01", "2024-11-01", "2025-11-01"].map((s) => h("11st", "그랜드십일절", s, 11));

/** 요일 기준: 11/20 전후 일요일 (2023년만 토요일) */
export const WEEKDAY_ANCHORED = ["2022-11-20", "2023-11-18", "2024-11-24", "2025-11-16", "2026-11-22"].map((s) =>
  h("musinsa", "무진장 겨울", s, 11, { confidence: "press" }),
);

/** 분기: 3·6·9·12월, 전달 말에 시작하기도 함 (5/31, 8/29, 11/30). 2025년 9월은 종료일 추정(기간 계산에서 뺌) */
export const QUARTERLY = (
  [
    ["2024-03-01", 7], ["2024-05-31", 7], ["2024-08-30", 7], ["2024-11-30", 7],
    ["2025-03-01", 7], ["2025-05-31", 8], ["2025-08-29", 30], ["2025-11-30", 7],
    ["2026-02-28", 7], ["2026-05-29", 7], ["2026-08-29", 6], ["2026-11-30", 7],
  ] as const
).map(([s, d]) => h("oliveyoung", "올영세일", s, d, d === 30 ? { endEstimated: true } : {}));

/** 매월 25일 (2월 26일처럼 달 말 근처여도 3월 회차와 섞이지 않아야 함) */
export const MONTHLY = [
  "2025-01-25", "2025-02-25", "2025-03-25", "2025-04-25", "2025-05-25", "2025-06-25", "2025-07-25", "2025-08-25", "2025-09-25", "2025-10-25", "2025-11-25", "2025-12-25",
  "2026-01-25", "2026-02-26", "2026-03-25", "2026-04-25", "2026-05-25", "2026-06-25", "2026-07-25", "2026-08-25", "2026-09-25", "2026-10-25", "2026-11-25",
].map((s) => h("oliveyoung", "올영데이", s, 3));

/** 표본 2개, 편차 0 */
export const TWO_SAMPLES = ["2025-07-10", "2026-07-10"].map((s) => h("kurly", "컬리 세일", s, 5));

/** 흩어진 기록, 2차 자료 */
export const NOISY = ["2022-04-03", "2023-04-15", "2024-04-09", "2025-04-21", "2026-04-12"].map((s) =>
  h("ohou", "오늘의집 페스타", s, 10, { confidence: "secondary" }),
);

/** 회차 1개 → 규칙 없음 (기본 패턴으로 대신) */
export const SINGLE = [h("ably", "에이블리 블랙프라이데이", "2025-11-17", 7)];

export const ALL_FIXTURES = [...DATE_ANCHORED, ...WEEKDAY_ANCHORED, ...QUARTERLY, ...MONTHLY, ...TWO_SAMPLES, ...NOISY, ...SINGLE];
