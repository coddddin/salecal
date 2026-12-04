import type { HistoryEntry } from "./types";
import { HISTORY_GLOBAL } from "./global";
import { HISTORY_KOREA } from "./korea";

export type { HistoryEntry } from "./types";

/** 최근 5년 정기 세일 실제 일정 전체 (브랜드·행사별로 묶어서 예측에 사용) */
export const HISTORY: HistoryEntry[] = [...HISTORY_KOREA, ...HISTORY_GLOBAL];
