import assert from "node:assert/strict";
import { test } from "node:test";
import { HISTORY } from "../../src/data/history";
import type { Pattern, SaleEvent } from "../../src/data/types";
import { brandHistory } from "../../src/lib/brand-page";
import { evidenceOf } from "../../src/lib/evidence";
import { anchorOf, backtestHistory, learnSeries, learnSeriesModels, nextPredicted } from "../history-model";
import { historyEventId, syncHistory } from "../history-sync";
import { predictEvents } from "../patterns";
import { MemoryStore } from "../store";
import { ALL_FIXTURES, DATE_ANCHORED, MONTHLY, NOISY, QUARTERLY, SINGLE, TWO_SAMPLES, WEEKDAY_ANCHORED } from "./history-fixtures";

const T = "2026-12-04";

test("기준 달: 달의 마지막 3일 시작은 다음 달 회차 (5/31 = 6월 -1, 8/29 = 9월 -3)", () => {
  assert.deepEqual(anchorOf("2025-05-31"), { year: 2025, month: 6, offset: -1 });
  assert.deepEqual(anchorOf("2025-08-29"), { year: 2025, month: 9, offset: -3 });
  assert.deepEqual(anchorOf("2025-12-30"), { year: 2026, month: 1, offset: -2 });
  assert.deepEqual(anchorOf("2025-11-16"), { year: 2025, month: 11, offset: 15 });
});

test("날짜 기준: 해마다 11/1 → 11/1 예측, 설명", () => {
  const m = learnSeries(DATE_ANCHORED)!;
  assert.equal(m.slots.length, 1);
  assert.equal(m.slots[0].anchor, "date");
  assert.equal(m.explanation, "최근 4년 모두 11월 1일 시작 (편차 0일)");
  assert.equal(m.durationDays, 11);
  assert.deepEqual(nextPredicted(m, T), { brandId: "11st", series: "그랜드십일절", start: "2027-11-01", end: "2027-11-11", slot: m.slots[0] });
});

test("요일 기준: 11/20 전후 일요일 (5번 중 4번 일요일)", () => {
  const m = learnSeries(WEEKDAY_ANCHORED)!;
  const s = m.slots[0];
  assert.equal(s.anchor, "weekday");
  assert.equal(s.weekday, 0);
  assert.equal(m.explanation, "최근 5년 중 4번 일요일 시작, 11월 16~24일 사이");
  // 2027-11-20(토) 기준 가장 가까운 일요일
  assert.equal(nextPredicted(m, T)!.start, "2027-11-21");
});

test("분기 행사: 3·6·9·12월, 전달 말 시작을 같은 회차로 묶음 + 기간 중앙값(추정 종료일 제외)", () => {
  const m = learnSeries(QUARTERLY)!;
  assert.deepEqual(m.slots.map((s) => s.month), [3, 6, 9, 12]);
  assert.deepEqual(m.slots.map((s) => s.offset), [0, -1, -3, -1]);
  assert.deepEqual(m.slots.map((s) => s.durationDays), [7, 7, 6, 7]); // 9월: 30일(추정)은 빼고 7·6 → 최근 값 쪽
  assert.match(m.explanation, /^연 4회\(3·6·9·12월\)/);
  assert.equal(nextPredicted(m, T)!.start, "2027-03-01");
  const after = nextPredicted(m, "2027-03-10")!;
  assert.equal(after.start, "2027-05-31");
});

test("매월 행사: 달 말 근처(2/26)도 3월 회차와 섞이지 않음", () => {
  const m = learnSeries(MONTHLY)!;
  assert.ok(m.slots.every((s) => s.occurrences.every((o) => o.start.slice(5, 7) === String(s.month).padStart(2, "0"))));
  assert.equal(nextPredicted(m, T)!.start, "2027-01-25");
});

test("신뢰도: 표본 많고 편차 없음·공식 > 표본 2개 > 흩어진 2차 자료", () => {
  const a = learnSeries(DATE_ANCHORED)!;
  const b = learnSeries(TWO_SAMPLES)!;
  const c = learnSeries(NOISY)!;
  assert.ok(a.confidence > b.confidence && b.confidence > c.confidence, `${a.confidence} ${b.confidence} ${c.confidence}`);
  assert.equal(a.level, "높음");
  assert.notEqual(c.level, "높음");
  assert.equal(learnSeries(SINGLE), null);
});

test("predictEvents: 과거 기록 규칙 우선, 기간(120일)·기존 일정 건너뜀, 기본 패턴은 규칙 없는 행사만", () => {
  const pattern = (title: string, brandId: string, months: number[], startDay: number): Pattern => ({
    id: title, brandId, title, months, startDay, days: 7, enabled: true, sourceUrl: "https://pattern",
  });
  const patterns = [pattern("올영세일", "oliveyoung", [3], 10), pattern("에이블리 블랙프라이데이", "ably", [3], 2)];
  const out = predictEvents(patterns, [], T, "now", { history: ALL_FIXTURES });
  const oy = out.filter((e) => e.brandId === "oliveyoung" && e.title === "올영세일");
  // 기록 규칙(3/1)만 쓰고, 같은 행사의 기본 패턴(3/10)은 무시. 6월은 120일 밖
  assert.deepEqual(oy.map((e) => [e.start, e.end, e.origin, e.status]), [["2027-03-01", "2027-03-07", "pattern", "expected"]]);
  assert.match(oy[0].summary!, /3월 1일/);
  assert.equal(oy[0].sourceUrl, QUARTERLY[QUARTERLY.length - 1].sourceUrl);
  // 같은 브랜드의 다른 행사(올영데이 1/25·2/26·3/25, 12월은 기록 1번뿐이라 없음)는 올영세일과 따로 예측
  assert.deepEqual(out.filter((e) => e.title === "올영데이").map((e) => e.start), ["2027-01-25", "2027-02-26", "2027-03-25"]);
  // 회차 1개 행사는 기본 패턴으로
  assert.ok(out.some((e) => e.brandId === "ably" && e.start === "2027-03-02"));

  // 이미 비슷한 일정이 있으면 만들지 않음
  const existing: SaleEvent = { id: "x", brandId: "oliveyoung", title: "3월 올영세일", start: "2027-03-02", end: "2027-03-08", status: "confirmed", sourceUrl: "", verifiedAt: "" };
  const out2 = predictEvents([], [existing], T, "now", { history: QUARTERLY });
  assert.equal(out2.length, 0);

  // 작년 확정 일정 → 1년 뒤 예측은 규칙을 배운 행사면 하지 않음 (이중 예측 방지)
  const lastYear: SaleEvent = { id: "ly", brandId: "11st", title: "그랜드십일절", start: "2025-12-20", end: "2025-12-25", status: "confirmed", origin: "auto", sourceUrl: "", verifiedAt: "" };
  assert.equal(predictEvents([], [lastYear], T, "now", { history: DATE_ANCHORED }).length, 0);
  assert.equal(predictEvents([], [lastYear], T, "now").length, 1); // 기록이 없으면 예전처럼
});

test("백테스트(leave-one-out / 이전 해만으로 학습): 가상 기록", () => {
  const r = backtestHistory(ALL_FIXTURES);
  const by = Object.fromEntries(r.series.map((s) => [s.series, s]));
  assert.equal(by["그랜드십일절"].mae, 0);
  assert.ok(by["올영세일"].mae <= 1.5 && by["올영세일"].max <= 2);
  assert.ok(by["무진장 겨울"].max <= 7);
  assert.equal(by["컬리 세일"], undefined); // 회차 3개 미만은 제외
  // 2024년부터는 이전 해(2년 이상)만으로 학습
  assert.deepEqual(by["그랜드십일절"].cases.map((c) => c.mode), ["loo", "loo", "earlier", "earlier"]);
  console.log(`가상 기록 백테스트: ${r.cases}건, 평균 오차 ${r.mae.toFixed(2)}일, 최대 ${r.max}일, 예측 없음 ${r.missed}건`);
});

/**
 * 과거 패턴으로는 맞힐 수 없는 실제 일정 변경 (최대 오차 검사에서만 뺀다. 평균 오차에는 포함)
 * - 쓱데이 2023: 해마다 10월 말~11월 초인데 그해만 11/13 시작
 * - 프라임데이 2026: 해마다 7월 둘째 주였다가 6월 말로 앞당김
 */
const KNOWN_SHIFTS = new Set(["ssg|쓱데이|2023-11-13", "amazon|프라임데이|2026-06-23"]);

test("백테스트: 실제 과거 기록(HISTORY) — 평균 오차 4일 이하, 최대 10일 이하", { skip: HISTORY.length === 0 ? "HISTORY 비어 있음" : false }, () => {
  const r = backtestHistory(HISTORY);
  for (const s of r.series) console.log(`  ${s.brandId} ${s.series}: ${s.n}회, 평균 ${s.mae.toFixed(1)}일, 최대 ${s.max}일${s.missed ? `, 예측 없음 ${s.missed}` : ""}`);
  console.log(`HISTORY 백테스트: ${r.cases}건, 평균 오차 ${r.mae.toFixed(2)}일, 최대 ${r.max}일, 예측 없음 ${r.missed}건`);
  assert.ok(r.mae <= 4, `평균 오차 ${r.mae}`);
  const big = r.series.flatMap((s) =>
    s.cases.filter((c) => c.error !== null && Math.abs(c.error) > 10 && !KNOWN_SHIFTS.has(`${s.brandId}|${s.series}|${c.actual}`)).map((c) => `${s.series} ${c.actual}: 예측 ${c.predicted} (${c.error}일)`),
  );
  assert.deepEqual(big, []);
});

test("과거 기록 동기화: 끝난 회차만 고정 id로, 두 번 실행해도 그대로, 관리자 수정·삭제 보호, 중복·정리", async () => {
  const store = new MemoryStore({
    sources: [],
    events: [
      // 수집기가 이미 등록해 둔 2025년 무진장 겨울 → 과거 기록으로 다시 만들지 않음
      { id: "auto-1", brandId: "musinsa", title: "무진장 겨울", start: "2025-11-16", end: "2025-11-26", status: "confirmed", origin: "auto", sourceUrl: "", verifiedAt: "" },
      // 예전에 넣었다가 기록에서 빠진 문서 → 정리
      { id: "hist-old", brandId: "11st", title: "그랜드십일절", start: "2021-11-02", end: "2021-11-11", status: "confirmed", origin: "history", sourceUrl: "", verifiedAt: "" },
    ],
    candidates: [], siteRequests: [], reports: {},
  });
  const history = [...DATE_ANCHORED, ...WEEKDAY_ANCHORED, { ...SINGLE[0], start: "2026-12-01", end: "2026-12-10" }];
  const r1 = await syncHistory(store, T, { now: "n1", history });
  // 11st 4 + musinsa 5 - 중복 1 = 8 (진행 중인 2026-12-01~10은 제외)
  assert.deepEqual(r1, { created: 8, updated: 0, removed: 1, protected: 0, duplicates: 1 });
  const id = historyEventId(DATE_ANCHORED[0]);
  const doc = store.data.events.find((e) => e.id === id)!;
  assert.deepEqual([doc.status, doc.origin, doc.title, doc.basis, doc.start], ["confirmed", "history", "그랜드십일절", "page", "2022-11-01"]);
  assert.equal(store.data.events.find((e) => e.id === historyEventId(WEEKDAY_ANCHORED[0]))!.basis, "news");
  assert.equal(evidenceOf(doc).line, "📚 과거 기록");

  const snapshot = JSON.stringify(store.data.events);
  const r2 = await syncHistory(store, T, { now: "n2", history });
  assert.deepEqual(r2, { created: 0, updated: 0, removed: 0, protected: 0, duplicates: 1 });
  assert.equal(JSON.stringify(store.data.events), snapshot); // 쓰기 없음

  // 관리자가 고친 문서(origin manual)는 덮어쓰지 않고, 지운 문서는 다시 만들지 않음
  await store.updateEvent(id, { origin: "manual", end: "2022-11-12" });
  const victim = historyEventId(DATE_ANCHORED[1]);
  await store.deleteEvent(victim);
  const r3 = await syncHistory(store, T, { now: "n3", history });
  assert.equal(r3.protected, 1);
  assert.equal(r3.created, 0);
  assert.equal(store.data.events.find((e) => e.id === id)!.end, "2022-11-12");
  assert.ok(!store.data.events.some((e) => e.id === victim));

  // 기록 값이 고쳐지면(같은 시작일) 내용만 갱신
  const fixed = history.map((h) => (h === DATE_ANCHORED[2] ? { ...h, end: "2024-11-12" } : h));
  const r4 = await syncHistory(store, T, { now: "n4", history: fixed });
  assert.equal(r4.updated, 1);
  assert.equal(store.data.events.find((e) => e.id === historyEventId(DATE_ANCHORED[2]))!.end, "2024-11-12");
});

test("과거 기록 문서는 예측·작년 일정 반복과 겹치지 않음 (지난 일정)", async () => {
  const store = new MemoryStore({ sources: [], events: [], candidates: [], siteRequests: [], reports: {} });
  await syncHistory(store, T, { now: "n", history: QUARTERLY });
  const out = predictEvents([], store.data.events, T, "now", { history: QUARTERLY });
  assert.deepEqual(out.map((e) => e.start), ["2027-03-01"]);
});

test("브랜드 페이지: 행사별 최근 5년 목록·규칙·신뢰도·다음 예상", () => {
  const views = brandHistory(ALL_FIXTURES, "oliveyoung", T);
  const oy = views.find((v) => v.series === "올영세일")!;
  assert.deepEqual(oy.years.map((y) => y.year), [2022, 2023, 2024, 2025, 2026]);
  assert.deepEqual(oy.years.map((y) => y.label), [null, null, "3/1, 5/31, 8/30, 11/30", "3/1, 5/31, 8/29, 11/30", "2/28, 5/29, 8/29, 11/30"]);
  assert.equal(oy.level, "높음");
  assert.deepEqual(oy.next, { start: "2027-03-01", end: "2027-03-07" });
  assert.equal(oy.slotRules.length, 4);
  const day = views.find((v) => v.series === "올영데이")!;
  assert.equal(day.years[4].label, "11회");
  const ably = brandHistory(ALL_FIXTURES, "ably", T)[0];
  assert.deepEqual([ably.rule, ably.next, ably.years[3].label], [null, null, "11/17~11/23"]);
  assert.equal(learnSeriesModels(ALL_FIXTURES).length, 6);
});

test("syncHistory: 지나간 예상 일정이 같은 회차의 과거 기록과 겹치면 '과거 기록으로 대체'로 숨김", async () => {
  const { syncHistory } = await import("../history-sync");
  const { MemoryStore } = await import("../store");
  const expected = {
    id: "pred", brandId: "oliveyoung", title: "올영세일", start: "2026-06-01", end: "2026-06-07",
    status: "expected" as const, origin: "pattern" as const, sourceUrl: "https://x", verifiedAt: "t",
  };
  const other = { ...expected, id: "other", brandId: "musinsa", title: "무진장 여름" }; // 다른 브랜드는 그대로
  const store = new MemoryStore({ sources: [], events: [expected, other], candidates: [], siteRequests: [], reports: {} });
  const r = await syncHistory(store, "2026-12-07", {
    now: "t",
    history: [{ brandId: "oliveyoung", series: "올영세일", start: "2026-05-31", end: "2026-06-06", sourceUrl: "https://src", confidence: "press" }],
  });
  assert.equal(r.superseded, 1);
  const pred = store.data.events.find((e) => e.id === "pred")!;
  assert.deepEqual([pred.hidden, pred.hiddenReason], [true, "superseded"]);
  assert.equal(store.data.events.find((e) => e.id === "other")!.hidden, undefined);
});
