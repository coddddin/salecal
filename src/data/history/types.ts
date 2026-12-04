/**
 * 정기 세일의 과거 실제 일정 (최근 5년). 예측 엔진이 이 데이터로 다음 일정을 추정한다.
 * 한 줄 = 한 회차. 같은 행사는 brandId + series(행사 이름)로 묶는다.
 */
export interface HistoryEntry {
  brandId: string;
  /** 행사 이름 (회차가 달라도 같은 값). 예: "올영세일", "무진장 여름" */
  series: string;
  /** 실제 시작일·종료일 (종료일 포함, YYYY-MM-DD) */
  start: string;
  end: string;
  /** 근거 링크 (보도자료·기사·공식 공지) */
  sourceUrl: string;
  /**
   * 근거의 확실성
   * - official: 공식 공지·보도자료
   * - press: 언론 보도
   * - secondary: 블로그·커뮤니티 정리 (다른 근거가 없을 때만)
   */
  confidence: "official" | "press" | "secondary";
  /** 종료일을 못 찾아 기간을 추정했으면 true */
  endEstimated?: boolean;
  note?: string;
}
