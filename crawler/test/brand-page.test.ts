import assert from "node:assert/strict";
import { test } from "node:test";
import { DEFAULT_PATTERNS } from "../../src/data/sources";
import type { SaleEvent } from "../../src/data/types";
import {
  brandDescription,
  brandHistory,
  earliestOccurrence,
  ddayText,
  describePattern,
  nextOccurrence,
  nextPatternEvent,
  pastNotInHistory,
  pickNextEvent,
  splitEvents,
} from "../../src/lib/brand-page";
import { rangeLabel } from "../../src/lib/dates";

const ev = (id: string, start: string, end: string, extra: Partial<SaleEvent> = {}): SaleEvent => ({
  id,
  brandId: "b",
  title: id,
  start,
  end,
  status: "confirmed",
  sourceUrl: "https://example.com",
  verifiedAt: "2026-12-01T00:00:00Z",
  ...extra,
});

const pat = (over: object) => ({ brandId: "b", title: "t", months: [6], startDay: 15, days: 11, enabled: true, sourceUrl: "u", ...over });

test("describePattern: 요일 기준 / 날짜 기준 / 매월", () => {
  assert.equal(describePattern(pat({ weekday: 0 })), "매년 6월 중순 일요일에 시작해 약 11일간");
  assert.equal(describePattern(pat({ months: [3, 6, 9, 12], startDay: 1, days: 7 })), "매년 3·6·9·12월 1일부터 7일간");
  assert.equal(describePattern(pat({ months: [11], startDay: 14, days: 17, weekday: 5 })), "매년 11월 중순 금요일에 시작해 약 17일간");
  assert.equal(describePattern(pat({ months: [11], startDay: 6, days: 11, weekday: 1 })), "매년 11월 초 월요일에 시작해 약 11일간");
  assert.equal(describePattern(pat({ months: [6], startDay: 24, days: 17, weekday: 5 })), "매년 6월 말 금요일에 시작해 약 17일간");
  assert.equal(describePattern(pat({ months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], startDay: 25, days: 3 })), "매월 25일부터 3일간");
});

test("nextOccurrence: 올해 남았으면 올해, 지났으면 다음 해, 진행 중이면 그대로", () => {
  const p = pat({ months: [3, 6, 9, 12], startDay: 1, days: 7 });
  assert.deepEqual(nextOccurrence(p, "2026-12-04"), { title: "t", start: "2026-12-01", end: "2026-12-07", sourceUrl: "u" }); // 진행 중
  assert.equal(nextOccurrence(p, "2026-12-08")?.start, "2027-03-01");
  assert.equal(nextOccurrence(p, "2026-04-10")?.start, "2026-06-01");
});

test("nextOccurrence: 요일 맞춤 (무진장 여름은 일요일)", () => {
  const p = pat({ weekday: 0 });
  const o = nextOccurrence(p, "2026-12-04");
  assert.ok(o);
  assert.equal(new Date(`${o.start}T00:00:00Z`).getUTCDay(), 0);
  assert.equal(o.start.slice(0, 7), "2027-06");
  assert.equal(o.end, new Date(Date.parse(`${o.start}T00:00:00Z`) + 10 * 86_400_000).toISOString().slice(0, 10));
});

test("nextOccurrence: 꺼진 규칙은 건너뜀, 가장 빠른 규칙 선택", () => {
  assert.equal(nextOccurrence(pat({ enabled: false }), "2026-01-01"), null);
  const best = nextPatternEvent([pat({ months: [9], title: "a" }), pat({ months: [7], title: "b" })], "2026-06-30");
  assert.equal(best?.title, "b");
  assert.equal(nextPatternEvent([], "2026-01-01"), null);
});

test("DEFAULT_PATTERNS 전부 다음 일정을 계산할 수 있다", () => {
  for (const p of DEFAULT_PATTERNS) assert.ok(nextOccurrence(p, "2026-12-04"), p.title);
});

test("pickNextEvent: 진행 중 우선, 없으면 가장 가까운 예정, 숨김·지난 일정 제외", () => {
  const today = "2026-12-04";
  const events = [
    ev("past", "2026-11-01", "2026-11-10"),
    ev("later", "2027-03-01", "2027-03-07"),
    ev("soon", "2026-12-20", "2026-12-25"),
    ev("hidden", "2026-12-05", "2026-12-06", { hidden: true }),
  ];
  assert.equal(pickNextEvent(events, today)?.id, "soon");
  assert.equal(pickNextEvent([...events, ev("live", "2026-12-01", "2026-12-07")], today)?.id, "live");
  assert.equal(pickNextEvent([ev("past", "2026-11-01", "2026-11-10")], today), null);
  assert.equal(pickNextEvent([], today), null);
});

test("splitEvents: 예정은 빠른 순, 지난 일정은 최근 순 최대 10개", () => {
  const today = "2026-12-04";
  const past = Array.from({ length: 12 }, (_, i) => ev(`p${i}`, `2026-0${(i % 9) + 1}-01`, `2026-0${(i % 9) + 1}-05`));
  const { upcoming, past: p } = splitEvents(
    [...past, ev("b", "2027-01-01", "2027-01-02"), ev("a", "2026-12-03", "2026-12-10")],
    today,
  );
  assert.deepEqual(upcoming.map((e) => e.id), ["a", "b"]);
  assert.equal(p.length, 10);
  assert.ok(p.every((e, i) => i === 0 || p[i - 1].start >= e.start));
});

test("ddayText", () => {
  assert.equal(ddayText("2026-12-01", "2026-12-07", "2026-12-04"), "진행 중 · D-3 종료");
  assert.equal(ddayText("2026-12-01", "2026-12-04", "2026-12-04"), "진행 중 · 오늘 종료");
  assert.equal(ddayText("2026-12-10", "2026-12-12", "2026-12-04"), "D-6");
});

test("brandDescription: 날짜가 있으면 포함", () => {
  const d = brandDescription("올리브영", { title: "올영세일", start: "2027-03-01", end: "2027-03-07", expected: true }, "2027-01-10");
  assert.match(d, /올리브영의 다음 세일은 올영세일/);
  assert.match(d, /3\/1\(월\)/);
  assert.match(d, /예상/);
  assert.match(brandDescription("올리브영", null, "2027-01-10"), /아직 알려진 다음 일정은 없어요/);
});

test("rangeLabel: 올해가 아닌 날짜에만 연도를 붙인다", () => {
  assert.equal(rangeLabel("2026-12-20", "2026-12-25", "2026-12-14"), "12/20(일) – 12/25(금)");
  assert.equal(rangeLabel("2027-06-13", "2027-06-20", "2026-12-14"), "2027년 6/13(일) – 6/20(일)");
  assert.equal(rangeLabel("2026-12-28", "2027-01-03", "2026-12-14"), "12/28(월) – 2027년 1/3(일)");
  assert.equal(rangeLabel("2025-11-11", "2025-11-11", "2026-12-14"), "2025년 11/11(화)");
});

test("earliestOccurrence: 기록 규칙보다 이른 패턴 예상이 있으면 그쪽 선택 (나이키 멤버 세일)", () => {
  const history = { title: "블랙프라이데이", start: "2027-11-19", end: "2027-11-30", sourceUrl: "u" };
  const pattern = nextPatternEvent([pat({ title: "멤버 세일", months: [5], startDay: 1, days: 13 })], "2026-12-14");
  assert.equal(earliestOccurrence([history, pattern])?.title, "멤버 세일");
  assert.equal(earliestOccurrence([null, history])?.title, "블랙프라이데이");
  assert.equal(earliestOccurrence([null]), null);
});

test("brandHistory: 기록 1번이면 같은 이름 패턴으로 다음 예상일 채움", () => {
  const history = [
    { brandId: "uniqlo", series: "감사제 (겨울)", start: "2026-11-27", end: "2026-12-10", sourceUrl: "u", confidence: "official" as const },
  ];
  const patterns = [{ brandId: "uniqlo", title: "감사제 (겨울)", months: [11], startDay: 27, days: 14, enabled: true, sourceUrl: "u" }];
  const view = brandHistory(history, "uniqlo", "2026-12-14", 5, patterns)[0];
  assert.equal(view.next?.start, "2027-11-27");
  assert.equal(brandHistory(history, "uniqlo", "2026-12-14")[0].next, null);
});

test("buyJudgment: 진행 중 세일은 지난 최대 할인율과 비교", async () => {
  const { buyJudgment, maxDiscountPercent } = await import("../../src/lib/brand-page");
  assert.equal(maxDiscountPercent("최대 46%"), 46);
  assert.equal(maxDiscountPercent("10~30%"), 30);
  assert.equal(maxDiscountPercent(undefined), null);
  const live = { title: "세일", start: "2026-12-10", end: "2026-12-20", expected: false, discount: "최대 50%" };
  assert.match(buyJudgment({ today: "2026-12-15", next: live, pastDiscounts: ["최대 55%"], historyCount: 5 })!.verdict, /지금 사도/);
  assert.match(
    buyJudgment({ today: "2026-12-15", next: { ...live, discount: "최대 20%" }, pastDiscounts: ["최대 55%"], historyCount: 5 })!.verdict,
    /기다려/,
  );
  // 할인율을 모르면 판단하지 않는다
  assert.equal(buyJudgment({ today: "2026-12-15", next: { ...live, discount: undefined }, pastDiscounts: ["최대 55%"], historyCount: 5 }), null);
});

test("buyJudgment: 다음 세일까지 남은 날수, 얇은 기록의 예상은 판단 안 함", async () => {
  const { buyJudgment } = await import("../../src/lib/brand-page");
  const soon = { title: "세일", start: "2026-12-25", end: "2026-12-31", expected: false };
  assert.match(buyJudgment({ today: "2026-12-15", next: soon, pastDiscounts: [], historyCount: 0 })!.verdict, /기다리세요/);
  const far = { title: "세일", start: "2027-06-15", end: "2027-06-25", expected: true };
  assert.match(buyJudgment({ today: "2026-12-15", next: far, pastDiscounts: [], historyCount: 9 })!.verdict, /지금 사도/);
  assert.equal(buyJudgment({ today: "2026-12-15", next: far, pastDiscounts: [], historyCount: 1 }), null);
  assert.equal(buyJudgment({ today: "2026-12-15", next: null, pastDiscounts: [], historyCount: 9 }), null);
  // 46~90일 구간도 비지 않는다 (90일 넘을 때와 같은 기준)
  const mid = { title: "세일", start: "2027-02-15", end: "2027-02-25", expected: false };
  const midJudgment = buyJudgment({ today: "2026-12-15", next: mid, pastDiscounts: [], historyCount: 0 });
  assert.match(midJudgment!.verdict, /지금 사도/);
  assert.match(midJudgment!.reason, /62일/);
});

test("pastNotInHistory: 최근 5년 타임라인과 겹치는 지난 일정은 뺀다", () => {
  const history = [
    { brandId: "musinsa", series: "무진장 블랙프라이데이", start: "2026-11-16", end: "2026-11-26", sourceUrl: "u", confidence: "press" as const },
    { brandId: "musinsa", series: "무진장 블랙프라이데이", start: "2025-11-17", end: "2025-11-27", sourceUrl: "u", confidence: "press" as const },
  ];
  const views = brandHistory(history, "musinsa", "2026-12-15");
  const past = [
    ev("dup-exact", "2026-11-16", "2026-11-26"),
    ev("dup-overlap", "2026-11-20", "2026-11-30"), // 수집 기간이 조금 달라도 같은 회차
    ev("other", "2026-09-01", "2026-09-07"),
  ];
  assert.deepEqual(pastNotInHistory(past, views).map((e) => e.id), ["other"]);
  // 기록이 없으면 지난 일정을 그대로 보여준다
  assert.deepEqual(pastNotInHistory(past, []).map((e) => e.id), ["dup-exact", "dup-overlap", "other"]);
});
