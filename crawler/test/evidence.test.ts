import assert from "node:assert/strict";
import { test } from "node:test";
import { evidenceOf, parseDomains, shortDate } from "../../src/lib/evidence";

const V = "2026-12-01T00:00:00Z";

test("parseDomains: 앞쪽 대괄호의 도메인만, 중복 제거", () => {
  assert.deepEqual(parseDomains("[a.com, b.com, a.com] 기사 제목"), ["a.com", "b.com"]);
  assert.deepEqual(parseDomains("기사 [a.com]"), []);
  assert.deepEqual(parseDomains(undefined), []);
  assert.deepEqual(parseDomains("[] 제목"), []);
});

test("shortDate: YYYY-MM-DD와 ISO(KST)", () => {
  assert.equal(shortDate("2026-12-01"), "12/1");
  assert.equal(shortDate("2026-11-30T16:00:00Z"), "12/1");
  assert.equal(shortDate("nope"), undefined);
  assert.equal(shortDate(undefined), undefined);
});

test("패턴 → 정기 일정", () => {
  const ev = evidenceOf({ origin: "pattern", verifiedAt: V });
  assert.equal(ev.kind, "pattern");
  assert.match(ev.line, /^🔁 정기 일정 패턴으로 예상/);
  assert.equal(ev.short, "정기 패턴");
});

test("basis news: 언론 N곳 + evidenceDate", () => {
  const ev = evidenceOf({ origin: "auto", basis: "news", summary: "[a.com, b.com, c.com] 올영세일", evidenceDate: "2026-11-28", verifiedAt: V });
  assert.equal(ev.line, "📰 언론 3곳 보도 · 최근 기사 11/28");
  assert.equal(ev.short, "언론 3곳");
  assert.equal(ev.domains.length, 3);
});

test("뉴스 날짜는 evidenceDate가 없으면 verifiedAt", () => {
  const ev = evidenceOf({ origin: "auto", basis: "news", summary: "[a.com] x", verifiedAt: "2026-12-01T03:00:00Z" });
  assert.equal(ev.line, "📰 언론 1곳 보도 · 최근 기사 12/1");
});

test("레거시: auto + 요약이 [ 로 시작하면 뉴스", () => {
  const ev = evidenceOf({ origin: "auto", summary: "[a.com, b.com] 제목", verifiedAt: V });
  assert.equal(ev.kind, "news");
  assert.equal(ev.short, "언론 2곳");
});

test("page / auto 그 외 → 공식 공지", () => {
  assert.equal(evidenceOf({ origin: "auto", basis: "page", verifiedAt: V }).line, "🏢 공식 공지에서 확인");
  assert.equal(evidenceOf({ origin: "auto", summary: "일반 요약", verifiedAt: V }).kind, "page");
});

test("manual / undefined → 운영자", () => {
  assert.equal(evidenceOf({ origin: "manual", verifiedAt: V }).short, "운영자");
  assert.equal(evidenceOf({ verifiedAt: V }).line, "✍️ 운영자가 직접 확인");
});

test("예시 데이터는 운영자 확인으로 보이지 않음", () => {
  assert.equal(evidenceOf({ sample: true, verifiedAt: "2026-12-01T00:00:00Z" }).kind, "sample");
});
