import type { SaleEvent } from "@/data/types";

export type EvidenceKind = "pattern" | "history" | "news" | "page" | "report" | "manual" | "sample";

export interface Evidence {
  kind: EvidenceKind;
  /** 상세 시트용 한 줄 (이모지 포함) */
  line: string;
  /** 카드용 짧은 문구 */
  short: string;
  /** 뉴스 근거일 때 보도한 언론 도메인 */
  domains: string[];
}

/** 요약 맨 앞의 "[a.com, b.com] 제목" 에서 도메인 목록을 꺼낸다. */
export function parseDomains(summary?: string): string[] {
  const m = summary?.match(/^\s*\[([^\]]*)\]/);
  if (!m) return [];
  return [...new Set(m[1].split(",").map((s) => s.trim()).filter(Boolean))];
}

/** YYYY-MM-DD 또는 ISO 시각 → "M/D" (Asia/Seoul 기준). 읽을 수 없으면 undefined. */
export function shortDate(value?: string): string | undefined {
  if (!value) return undefined;
  const ymd = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (ymd) return `${Number(ymd[2])}/${Number(ymd[3])}`;
  const t = Date.parse(value);
  if (Number.isNaN(t)) return undefined;
  const kst = new Date(t + 9 * 3600_000);
  return `${kst.getUTCMonth() + 1}/${kst.getUTCDate()}`;
}

export function evidenceOf(e: Pick<SaleEvent, "origin" | "basis" | "summary" | "evidenceDate" | "verifiedAt" | "sample">): Evidence {
  // 화면 개발용 예시 데이터는 '운영자 확인'처럼 보이면 안 된다
  if (e.sample) {
    return { kind: "sample", line: "🧪 화면 확인용 예시 데이터", short: "예시", domains: [] };
  }
  if (e.origin === "pattern") {
    return { kind: "pattern", line: "🔁 정기 일정 패턴으로 예상", short: "정기 패턴", domains: [] };
  }
  // 과거 기록(최근 5년 조사 자료)에서 옮긴 지난 일정
  if (e.origin === "history") {
    return { kind: "history", line: "📚 과거 기록", short: "과거 기록", domains: [] };
  }
  // 이용자 제보 → 관리자가 근거 링크를 확인하고 승인
  if (e.basis === "report") {
    return { kind: "report", line: "🙋 이용자 제보 · 운영자 확인", short: "이용자 제보", domains: [] };
  }
  const legacyNews = e.origin === "auto" && !e.basis && /^\s*\[/.test(e.summary ?? "");
  if (e.basis === "news" || legacyNews) {
    const domains = parseDomains(e.summary);
    const d = shortDate(e.evidenceDate) ?? shortDate(e.verifiedAt);
    const n = domains.length;
    const count = n > 0 ? `언론 ${n}곳 보도` : "언론 보도";
    return {
      kind: "news",
      line: `📰 ${count}${d ? ` · 최근 기사 ${d}` : ""}`,
      short: n > 0 ? `언론 ${n}곳` : "언론 보도",
      domains,
    };
  }
  if (e.basis === "page" || e.origin === "auto") {
    return { kind: "page", line: "🏢 공식 공지에서 확인", short: "공식 공지", domains: [] };
  }
  return { kind: "manual", line: "✍️ 운영자가 직접 확인", short: "운영자", domains: [] };
}
