import type { SaleEvent } from "../src/data/types";
import type { Extracted } from "./extract";

export type Decision =
  | { kind: "skip"; reason: string }
  | { kind: "create" }
  | { kind: "confirm"; eventId: string }
  | { kind: "touch"; eventId: string }
  | { kind: "candidate"; reason: string; relatedEventId?: string };

const MAX_DAYS = 60;
const day = (d: string) => Date.parse(d) / 86_400_000;

/**
 * 추출 결과를 어떻게 처리할지 결정.
 * - 공식 출처 + 세일 단어 + 정상 기간 → 자동 등록/확정
 * - 그 밖에 애매한 건 관리자 승인 대기
 */
export function classify(
  x: Extracted,
  opts: { brandId: string; official: boolean; today: string; existing: SaleEvent[]; untrustedReason?: string },
): Decision {
  const { brandId, official, today, existing } = opts;
  const len = day(x.end) - day(x.start);
  if (x.end < today) return { kind: "skip", reason: "이미 끝난 행사" };
  if (len > MAX_DAYS) return { kind: "skip", reason: `기간이 너무 김 (${len}일)` };
  if (day(x.start) - day(today) > 200) return { kind: "skip", reason: "너무 먼 미래" };

  // 같은 브랜드에서 기간이 겹치거나 시작일이 7일 이내로 가까운 일정
  const related = existing
    .filter((e) => e.brandId === brandId)
    .find((e) => (e.start <= x.end && e.end >= x.start) || Math.abs(day(e.start) - day(x.start)) <= 7);

  const confident = official && x.hasKeyword;

  if (related) {
    const same = related.start === x.start && related.end === x.end;
    if (related.status === "expected") {
      return confident
        ? { kind: "confirm", eventId: related.id }
        : { kind: "candidate", reason: "예상 일정과 겹치는 발표 (확정 여부 확인)", relatedEventId: related.id };
    }
    if (same) return { kind: "touch", eventId: related.id };
    return { kind: "candidate", reason: "확정 일정과 날짜가 다름", relatedEventId: related.id };
  }

  if (confident) return { kind: "create" };
  return {
    kind: "candidate",
    reason: !official ? (opts.untrustedReason ?? "공식 출처가 아님") : "제목에 세일 관련 단어가 없음",
  };
}
