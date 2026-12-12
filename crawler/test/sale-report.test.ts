import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { SaleEvent, Source } from "../../src/data/types";
import { evidenceOf } from "../../src/lib/evidence";
import {
  cleanReportUrl,
  EMPTY_REPORT,
  findNearbyEvents,
  kstDay,
  nextReportSlot,
  OTHER_BRAND,
  REPORT_DAILY_LIMIT,
  reportDayOf,
  reportId,
  rulesAllowCreate,
  toReportDoc,
  validateReport,
  type ReportDraft,
} from "../../src/lib/sale-report";
import type { Fetcher } from "../fetch";
import type { NewsSearch } from "../news";
import { runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const brands = new Set(["oliveyoung", "29cm"]);
const ok: ReportDraft = { ...EMPTY_REPORT, brandId: "oliveyoung", title: "올영세일", start: "2026-12-01", end: "2026-12-07", sourceUrl: "https://www.oliveyoung.co.kr/event" };

// ── 폼 검증 ──

test("제보 폼: 정상 입력은 통과, 메모는 선택", () => {
  assert.deepEqual(validateReport(ok, brands), {});
  assert.deepEqual(validateReport({ ...ok, note: "앱 전용".padEnd(200, ".") }, brands), {});
  assert.ok(validateReport({ ...ok, note: "가".repeat(201) }, brands).note);
});

test("제보 폼: 브랜드는 목록에서, 없으면 기타 + 이름", () => {
  assert.ok(validateReport({ ...ok, brandId: "" }, brands).brandId);
  assert.ok(validateReport({ ...ok, brandId: "unknown" }, brands).brandId);
  assert.ok(validateReport({ ...ok, brandId: OTHER_BRAND, brandName: "  " }, brands).brandName);
  assert.ok(validateReport({ ...ok, brandId: OTHER_BRAND, brandName: "가".repeat(41) }, brands).brandName);
  assert.deepEqual(validateReport({ ...ok, brandId: OTHER_BRAND, brandName: "무신사 스탠다드" }, brands), {});
});

test("제보 폼: 행사 이름·날짜", () => {
  assert.ok(validateReport({ ...ok, title: "   " }, brands).title);
  assert.ok(validateReport({ ...ok, title: "가".repeat(61) }, brands).title);
  assert.ok(validateReport({ ...ok, start: "" }, brands).start);
  assert.ok(validateReport({ ...ok, start: "2026-02-30" }, brands).start); // 없는 날짜
  assert.ok(validateReport({ ...ok, end: "2026-11-30" }, brands).end); // 시작보다 빠름
  assert.ok(validateReport({ ...ok, end: "2027-06-01" }, brands).end); // 너무 김
  assert.deepEqual(validateReport({ ...ok, end: ok.start }, brands), {}); // 하루짜리
});

test("제보 폼: 근거 링크는 필수, http/https만", () => {
  assert.ok(validateReport({ ...ok, sourceUrl: "" }, brands).sourceUrl);
  for (const bad of ["javascript:alert(1)", "ftp://a.com/x", "data:text/html,hi", "https://", "https://localhost", "oliveyoung.co.kr", "https://a.com/x y", "https://user:pw@a.com"]) {
    assert.equal(cleanReportUrl(bad), null, bad);
    assert.ok(validateReport({ ...ok, sourceUrl: bad }, brands).sourceUrl, bad);
  }
  assert.equal(cleanReportUrl("  http://news.example.com/a?b=1  "), "http://news.example.com/a?b=1");
  assert.equal(cleanReportUrl(`https://a.com/${"x".repeat(500)}`), null);
});

test("제보 문서: 값 정리, 기타일 때만 brandName, 빈 메모는 빼기", () => {
  assert.deepEqual(toReportDoc({ ...ok, title: " 올영세일 ", note: "  " }, "u1"), {
    uid: "u1",
    brandId: "oliveyoung",
    title: "올영세일",
    start: "2026-12-01",
    end: "2026-12-07",
    sourceUrl: "https://www.oliveyoung.co.kr/event",
    status: "pending",
  });
  const other = toReportDoc({ ...ok, brandId: OTHER_BRAND, brandName: " 새 브랜드 ", note: " 메모 " }, "u1");
  assert.equal(other.brandName, "새 브랜드");
  assert.equal(other.note, "메모");
  assert.equal("brandName" in toReportDoc({ ...ok, brandName: "남은 값" }, "u1"), false);
});

// ── 하루 제한 (문서 ID) ──

test("하루 번호: 한국 시간 자정 기준", () => {
  const a = Date.parse("2026-12-11T14:59:59Z"); // KST 12/11 23:59:59
  const b = Date.parse("2026-12-11T15:00:00Z"); // KST 12/12 00:00
  assert.equal(kstDay(b) - kstDay(a), 1);
  assert.equal(kstDay(b), Date.UTC(2026, 11, 12) / 86_400_000);
});

test("제보 번호: 오늘 남은 첫 번호, 다 쓰면 null. 어제 것은 세지 않음", () => {
  assert.equal(nextReportSlot("u", 100, []), 1);
  assert.equal(nextReportSlot("u", 100, ["u_100_1", "u_99_2", "v_100_2"]), 2);
  const full = Array.from({ length: REPORT_DAILY_LIMIT }, (_, i) => reportId("u", 100, i + 1));
  assert.equal(nextReportSlot("u", 100, full), null);
  assert.equal(nextReportSlot("u", 101, full), 1);
  assert.equal(reportDayOf("kakao:1_20434_2"), 20434);
  assert.equal(reportDayOf("a_b_20434_1"), 20434);
  assert.equal(reportDayOf("x"), null);
});

// ── 규칙 (firestore.rules 와 같은 검증을 TS로) ──

const NOW = Date.parse("2026-12-12T03:00:00Z");
const DAY = kstDay(NOW);
const good = () => ({ ...toReportDoc(ok, "u1"), createdAt: NOW }) as Record<string, unknown>;
const allow = (over: { authUid?: string | null; id?: string; data?: Record<string, unknown> } = {}) =>
  rulesAllowCreate({ authUid: "u1", id: reportId("u1", DAY, 1), data: good(), nowMs: NOW, ...over });

test("규칙: 본인 uid로, 오늘 번호(1~3)로만 생성", () => {
  assert.equal(allow(), true);
  assert.equal(allow({ id: reportId("u1", DAY, REPORT_DAILY_LIMIT) }), true);
  assert.equal(allow({ authUid: null }), false);
  assert.equal(allow({ authUid: "u2" }), false); // 남의 uid로
  assert.equal(allow({ id: reportId("u1", DAY, REPORT_DAILY_LIMIT + 1) }), false); // 하루 제한 초과
  assert.equal(allow({ id: reportId("u1", DAY - 1, 1) }), false); // 어제 번호
  assert.equal(allow({ id: reportId("u2", DAY, 1) }), false);
  assert.equal(allow({ id: "anything" }), false);
});

test("규칙: 필드 화이트리스트, status pending, createdAt = 서버 시각", () => {
  assert.equal(allow({ data: { ...good(), status: "approved" } }), false);
  assert.equal(allow({ data: { ...good(), eventId: "x" } }), false);
  assert.equal(allow({ data: { ...good(), email: "a@b.c" } }), false);
  assert.equal(allow({ data: { ...good(), createdAt: NOW - 1 } }), false);
  const { sourceUrl: _omit, ...noUrl } = good();
  void _omit;
  assert.equal(allow({ data: noUrl }), false);
  assert.equal(allow({ data: { ...good(), note: "메모" } }), true);
  assert.equal(allow({ data: { ...good(), note: "가".repeat(201) } }), false);
});

test("규칙: 길이·날짜·URL 형식", () => {
  assert.equal(allow({ data: { ...good(), title: "" } }), false);
  assert.equal(allow({ data: { ...good(), title: "가".repeat(61) } }), false);
  assert.equal(allow({ data: { ...good(), start: "2026-1-1" } }), false);
  assert.equal(allow({ data: { ...good(), end: "2026-11-30" } }), false);
  assert.equal(allow({ data: { ...good(), sourceUrl: "javascript:alert(1)" } }), false);
  assert.equal(allow({ data: { ...good(), sourceUrl: "https://a.com/x y" } }), false);
  assert.equal(allow({ data: { ...good(), sourceUrl: `https://a.com/${"x".repeat(500)}` } }), false);
  assert.equal(allow({ data: { ...good(), brandId: "Bad Id" } }), false);
});

test("규칙: 기타 브랜드는 brandName 필수, 아니면 금지", () => {
  assert.equal(allow({ data: { ...good(), brandId: OTHER_BRAND } }), false);
  assert.equal(allow({ data: { ...good(), brandId: OTHER_BRAND, brandName: "새 브랜드" } }), true);
  assert.equal(allow({ data: { ...good(), brandId: OTHER_BRAND, brandName: "가".repeat(41) } }), false);
  assert.equal(allow({ data: { ...good(), brandName: "올리브영" } }), false);
});

test("규칙 파일: TS 검증과 같은 제한값을 쓴다", () => {
  const rules = readFileSync(new URL("../../firestore.rules", import.meta.url), "utf8");
  const block = rules.slice(rules.indexOf("function kstDay"), rules.indexOf("match /saleReports"));
  for (const s of ["32400000", "86400000", "<= 40", "<= 60", "<= 500", "<= 200", "d.status == 'pending'", "d.createdAt == request.time", "d.uid == request.auth.uid"]) {
    assert.ok(block.includes(s), s);
  }
  const slots = block.match(/\[p \+ '1'.*\]/)?.[0] ?? "";
  assert.equal((slots.match(/p \+ '/g) ?? []).length, REPORT_DAILY_LIMIT);
  assert.match(rules, /match \/saleReports\/\{id\} \{\s*allow create: if request\.auth != null && validSaleReport\(id\);/);
  assert.match(rules, /allow update, delete: if isAdmin\(\);\s*\}\s*\}\s*\}\s*$/);
});

// ── 승인 전 겹침 확인 ──

const ev = (p: Partial<SaleEvent>): SaleEvent => ({
  id: "e",
  brandId: "oliveyoung",
  title: "올영세일",
  start: "2026-12-01",
  end: "2026-12-07",
  status: "confirmed",
  sourceUrl: "https://a.com",
  verifiedAt: "2026-11-01T00:00:00Z",
  ...p,
});

test("겹침 확인: 같은 브랜드, 기간이 겹치거나 2주 안쪽만. 같은 이름이 먼저", () => {
  const events = [
    ev({ id: "far", start: "2026-10-01", end: "2026-10-05" }),
    ev({ id: "near", title: "다른 행사", start: "2026-12-12", end: "2026-12-14" }), // 4일 차이
    ev({ id: "same", start: "2026-12-03", end: "2026-12-09" }),
    ev({ id: "other-brand", brandId: "29cm" }),
    ev({ id: "sample", sample: true }),
  ];
  const r = findNearbyEvents({ brandId: "oliveyoung", title: "올영 세일", start: "2026-12-01", end: "2026-12-07" }, events);
  assert.deepEqual(
    r.map((n) => [n.event.id, n.gap, n.overlap, n.sameName]),
    [
      ["same", 0, true, true],
      ["near", 4, false, false],
    ],
  );
  assert.deepEqual(findNearbyEvents({ brandId: "oliveyoung", title: "x", start: "", end: "" }, events), []);
});

// ── 근거 배지 ──

test("근거 배지: basis report → 이용자 제보", () => {
  const e = evidenceOf({ origin: "manual", basis: "report", verifiedAt: "2026-12-01T00:00:00Z" });
  assert.deepEqual([e.kind, e.short, e.line], ["report", "이용자 제보", "🙋 이용자 제보 · 운영자 확인"]);
});

// ── 수집기 연동 ──

const gSrc: Source = { id: "g-disc", brandId: "gmarket", kind: "discover", url: "https://www.gmarket.co.kr", query: "G마켓 할인 행사", official: false, enabled: true };
const okFetcher: Fetcher = { get: async () => "", allowed: async () => true };
const twoPress: NewsSearch = {
  search: async () => [
    { title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", description: "", link: "https://n0.example/a", publisher: "a.com", date: "2026-11-27" },
    { title: "지마켓 '월첫세일' 1~3일 진행", description: "", link: "https://n1.example/a", publisher: "b.com", date: "2026-11-27" },
  ],
};

test("수집기: 승인된 제보 일정은 새 행사로 다시 잡지 않고, 뉴스가 뒷받침하면 근거가 news로 오른다", async () => {
  const reported = ev({ id: "rep", brandId: "gmarket", title: "월첫세일", start: "2026-12-01", end: "2026-12-03", origin: "manual", basis: "report" });
  const store = new MemoryStore({ sources: [gSrc], events: [reported], candidates: [], siteRequests: [], reports: {} });
  const s = await runCrawl(store, { fetcher: okFetcher, news: twoPress }, { today: "2026-11-28", now: "2026-11-28T00:00:00Z" });
  assert.deepEqual(s.discovered, []);
  assert.equal(store.data.events.length, 1);
  const e = store.data.events[0];
  assert.deepEqual([e.origin, e.basis, e.evidenceDate], ["manual", "news", "2026-11-27"]);
});

test("수집기: 승인된 제보 이름은 일정이 없어도 아는 이름(knownNames)으로 쓴다", async () => {
  // 같은 기간의 다른 이름 일정이 있을 때, 모르는 이름이면 "새 행사 발견" 후보가 되지만 제보로 알려진 이름이면 새 행사로 보지 않는다
  const base = () => [ev({ id: "bsd", brandId: "gmarket", title: "빅스마일데이", start: "2026-11-30", end: "2026-12-05", origin: "manual" })];
  const fresh = new MemoryStore({ sources: [gSrc], events: base(), candidates: [], siteRequests: [], reports: {} });
  await runCrawl(fresh, { fetcher: okFetcher, news: twoPress }, { today: "2026-11-28", now: "t" });
  assert.match(fresh.data.candidates[0]?.reason ?? "", /^새 행사 발견/);

  const known = new MemoryStore({ sources: [gSrc], events: base(), candidates: [], siteRequests: [], reports: {}, reportedNames: [{ brandId: "gmarket", title: "월첫세일" }] });
  await runCrawl(known, { fetcher: okFetcher, news: twoPress }, { today: "2026-11-28", now: "t" });
  assert.ok(!known.data.candidates.some((c) => c.reason.startsWith("새 행사 발견")), JSON.stringify(known.data.candidates));
});
