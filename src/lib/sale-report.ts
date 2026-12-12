import type { SaleEvent } from "../data/types";
import { diffDays } from "./dates";

/**
 * 이용자 세일 제보. Firestore `saleReports/{uid}_{KST 날짜 번호}_{1~REPORT_DAILY_LIMIT}`.
 * 문서 ID에 오늘 날짜와 순번을 넣어, 규칙만으로 하루 제보 수를 제한한다
 * (같은 ID는 두 번 만들 수 없고, 수정은 관리자만 가능).
 * 아래 검증 함수들은 firestore.rules 의 validSaleReport 와 같은 규칙이다. 한쪽을 바꾸면 다른 쪽도 바꾼다.
 */

export const REPORT_DAILY_LIMIT = 3;
/** 목록에 없는 브랜드 ("기타 + 이름") */
export const OTHER_BRAND = "other";
export const REPORT_MAX = { title: 60, brandName: 40, note: 200, url: 500 } as const;
/** 폼에서만 보는 최대 기간 (규칙에서는 날짜 계산을 하지 않음) */
export const REPORT_MAX_DAYS = 92;

export type ReportStatus = "pending" | "approved" | "rejected";

export interface SaleReport {
  id: string;
  uid: string;
  brandId: string;
  brandName?: string;
  title: string;
  start: string;
  end: string;
  sourceUrl: string;
  note?: string;
  status: ReportStatus;
  /** Firestore 서버 시각 (serverTimestamp) */
  createdAt?: { toMillis(): number } | null;
  /** 관리자 처리 결과 */
  eventId?: string;
  approvedBrandId?: string;
  reviewedAt?: string;
}

export interface ReportDraft {
  brandId: string;
  brandName: string;
  title: string;
  start: string;
  end: string;
  sourceUrl: string;
  note: string;
}

export const EMPTY_REPORT: ReportDraft = { brandId: "", brandName: "", title: "", start: "", end: "", sourceUrl: "", note: "" };

/** 규칙과 같은 모양 검사 (rules 의 matches 는 문자열 전체 일치) */
const DATE_RE = /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/;
const URL_RE = /^https?:\/\/\S+$/;
const BRAND_ID_RE = /^[a-z0-9][a-z0-9-]{0,59}$/;

/** 달력에 실제로 있는 날짜인지 (2026-02-30 같은 값 거르기) */
function isRealDate(s: string): boolean {
  if (!DATE_RE.test(s)) return false;
  const [y, m, d] = s.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}

/** http/https 주소만. 실패하면 null */
export function cleanReportUrl(raw: string): string | null {
  const v = raw.trim();
  if (!v || v.length > REPORT_MAX.url || !URL_RE.test(v)) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "http:" && u.protocol !== "https:") return null;
    if (!u.hostname.includes(".") || u.username || u.password) return null;
    return v;
  } catch {
    return null;
  }
}

/** 제보 폼 검증. 필드별 오류 메시지, 비어 있으면 통과 */
export function validateReport(d: ReportDraft, brandIds: ReadonlySet<string>): Partial<Record<keyof ReportDraft, string>> {
  const e: Partial<Record<keyof ReportDraft, string>> = {};
  if (d.brandId === OTHER_BRAND) {
    const n = d.brandName.trim();
    if (!n) e.brandName = "브랜드 이름을 입력해 주세요.";
    else if (n.length > REPORT_MAX.brandName) e.brandName = `${REPORT_MAX.brandName}자 이내로 써 주세요.`;
  } else if (!brandIds.has(d.brandId) || !BRAND_ID_RE.test(d.brandId)) {
    e.brandId = "브랜드를 골라 주세요.";
  }
  const title = d.title.trim();
  if (!title) e.title = "행사 이름을 입력해 주세요.";
  else if (title.length > REPORT_MAX.title) e.title = `${REPORT_MAX.title}자 이내로 써 주세요.`;
  if (!isRealDate(d.start)) e.start = "시작일을 골라 주세요.";
  if (!isRealDate(d.end)) e.end = "종료일을 골라 주세요.";
  else if (isRealDate(d.start)) {
    if (d.end < d.start) e.end = "종료일이 시작일보다 빨라요.";
    else if (diffDays(d.start, d.end) >= REPORT_MAX_DAYS) e.end = `기간이 너무 길어요 (최대 ${REPORT_MAX_DAYS}일).`;
  }
  if (!d.sourceUrl.trim()) e.sourceUrl = "근거 링크를 넣어 주세요.";
  else if (!cleanReportUrl(d.sourceUrl)) e.sourceUrl = "http:// 또는 https:// 로 시작하는 주소를 넣어 주세요.";
  if (d.note.trim().length > REPORT_MAX.note) e.note = `${REPORT_MAX.note}자 이내로 써 주세요.`;
  return e;
}

/** Firestore에 쓸 필드 (createdAt 은 호출하는 쪽에서 serverTimestamp()로 넣는다) */
export function toReportDoc(d: ReportDraft, uid: string) {
  const other = d.brandId === OTHER_BRAND;
  const note = d.note.trim();
  return {
    uid,
    brandId: d.brandId,
    ...(other ? { brandName: d.brandName.trim() } : {}),
    title: d.title.trim(),
    start: d.start,
    end: d.end,
    sourceUrl: d.sourceUrl.trim(),
    ...(note ? { note } : {}),
    status: "pending" as const,
  };
}

/** 한국 시간 기준 날짜 번호 (1970-01-01부터 며칠째). 규칙: math.floor((request.time.toMillis() + 32400000) / 86400000.0) */
export function kstDay(ms: number): number {
  return Math.floor((ms + 9 * 3_600_000) / 86_400_000);
}

export const reportId = (uid: string, day: number, n: number) => `${uid}_${day}_${n}`;

/** 오늘 남은 제보 번호 (1부터). 다 썼으면 null */
export function nextReportSlot(uid: string, day: number, existingIds: Iterable<string>): number | null {
  const used = new Set(existingIds);
  for (let n = 1; n <= REPORT_DAILY_LIMIT; n++) if (!used.has(reportId(uid, day, n))) return n;
  return null;
}

/** 문서 ID에서 날짜 번호를 꺼낸다 (uid 에 "_"가 있어도 뒤에서부터 읽음) */
export function reportDayOf(id: string): number | null {
  const parts = id.split("_");
  if (parts.length < 3) return null;
  const day = Number(parts[parts.length - 2]);
  return Number.isInteger(day) ? day : null;
}

/**
 * firestore.rules 의 saleReports 생성 규칙을 그대로 옮긴 것 (에뮬레이터 없이 테스트하려고).
 * createdAt 은 serverTimestamp() 를 뜻하는 요청 시각(nowMs)과 같아야 한다.
 */
export function rulesAllowCreate(req: { authUid: string | null; id: string; data: Record<string, unknown>; nowMs: number }): boolean {
  const { authUid, id, data: d, nowMs } = req;
  if (authUid === null) return false;
  const keys = Object.keys(d);
  const required = ["uid", "brandId", "title", "start", "end", "sourceUrl", "status", "createdAt"];
  const allowed = new Set([...required, "brandName", "note"]);
  if (!required.every((k) => keys.includes(k)) || !keys.every((k) => allowed.has(k))) return false;
  if (d.uid !== authUid) return false;
  const day = kstDay(nowMs);
  const slots = Array.from({ length: REPORT_DAILY_LIMIT }, (_, i) => reportId(authUid, day, i + 1));
  if (!slots.includes(id)) return false;
  if (d.status !== "pending" || d.createdAt !== nowMs) return false;
  const str = (v: unknown, min: number, max: number) => typeof v === "string" && v.length >= min && v.length <= max;
  if (typeof d.brandId !== "string" || !BRAND_ID_RE.test(d.brandId)) return false;
  if (d.brandId === OTHER_BRAND ? !str(d.brandName, 1, REPORT_MAX.brandName) : "brandName" in d) return false;
  if (!str(d.title, 1, REPORT_MAX.title)) return false;
  if (typeof d.start !== "string" || !DATE_RE.test(d.start)) return false;
  if (typeof d.end !== "string" || !DATE_RE.test(d.end) || d.end < d.start) return false;
  if (!str(d.sourceUrl, 0, REPORT_MAX.url) || !URL_RE.test(d.sourceUrl as string)) return false;
  if ("note" in d && !str(d.note, 0, REPORT_MAX.note)) return false;
  return true;
}

export interface NearbyEvent {
  event: SaleEvent;
  /** 두 기간 사이 빈 날 수 (겹치면 0) */
  gap: number;
  overlap: boolean;
  sameName: boolean;
}

const nameKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/** 승인 전 확인용: 같은 브랜드에서 기간이 겹치거나 가까운(withinDays 이내) 기존 일정 */
export function findNearbyEvents(
  r: { brandId: string; title: string; start: string; end: string },
  events: readonly SaleEvent[],
  withinDays = 14,
): NearbyEvent[] {
  if (!isRealDate(r.start) || !isRealDate(r.end)) return [];
  const out: NearbyEvent[] = [];
  for (const e of events) {
    if (e.brandId !== r.brandId || e.sample) continue;
    const overlap = e.start <= r.end && e.end >= r.start;
    const gap = overlap ? 0 : e.end < r.start ? diffDays(e.end, r.start) - 1 : diffDays(r.end, e.start) - 1;
    if (gap > withinDays) continue;
    out.push({ event: e, gap, overlap, sameName: nameKey(e.title) === nameKey(r.title) });
  }
  return out.sort((a, b) => Number(b.sameName) - Number(a.sameName) || a.gap - b.gap);
}
