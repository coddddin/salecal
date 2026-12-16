import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaleEvent } from "../../src/data/types";
import { finalizeForUser, MAX_PER_USER, planForUser, type PushUser } from "../../src/lib/push-plan";

const ev = (over: Partial<SaleEvent> = {}): SaleEvent => ({
  id: "e1",
  brandId: "oliveyoung",
  title: "올영세일",
  start: "2026-12-10",
  end: "2026-12-16",
  status: "confirmed",
  sourceUrl: "https://example.com/a",
  verifiedAt: "2026-11-30T00:00:00Z",
  ...over,
});
const user = (over: Partial<PushUser> = {}): PushUser => ({ uid: "u1", brands: ["oliveyoung"], alarmDays: 1, ...over });
const names = { oliveyoung: "올리브영" };

test("push: 시작 alarmDays일 전에 알림", () => {
  const p = planForUser(user(), [ev()], "2026-12-09", names);
  assert.equal(p.length, 1);
  assert.equal(p[0].key, "e1:start:2026-12-10");
  assert.match(p[0].title, /^내일 시작 · /);
  assert.equal(p[0].url, "/?event=e1");
});

test("push: 알림 시점 전에는 보내지 않고, 늦게 등록돼도 시작일까지는 보냄", () => {
  assert.equal(planForUser(user({ alarmDays: 1 }), [ev()], "2026-12-08", names).length, 0);
  const late = planForUser(user({ alarmDays: 3 }), [ev()], "2026-12-09", names);
  assert.equal(late.length, 1);
  assert.match(planForUser(user({ alarmDays: 0 }), [ev()], "2026-12-10", names)[0].title, /^오늘 시작/);
  assert.match(planForUser(user({ alarmDays: 3 }), [ev()], "2026-12-07", names)[0].title, /^3일 후 시작/);
});

test("push: 3일 이상 세일은 종료 전날·당일 곧 종료 알림", () => {
  const p = planForUser(user(), [ev()], "2026-12-15", names);
  assert.equal(p.length, 1);
  assert.equal(p[0].key, "e1:end:2026-12-16");
  assert.match(p[0].title, /^내일 마감/);
  assert.match(planForUser(user(), [ev()], "2026-12-16", names)[0].title, /^오늘 마감/);
  // 이틀짜리 세일은 종료 알림 없음
  assert.equal(planForUser(user(), [ev({ start: "2026-12-15", end: "2026-12-16" })], "2026-12-16", names).length, 0);
});

test("push: 구독 안 한 브랜드, 숨김, 예시 일정은 제외", () => {
  const today = "2026-12-09";
  assert.equal(planForUser(user({ brands: ["musinsa"] }), [ev()], today, names).length, 0);
  assert.equal(planForUser(user(), [ev({ hidden: true })], today, names).length, 0);
  assert.equal(planForUser(user(), [ev({ sample: true })], today, names).length, 0);
});

test("push: 예상 일정은 [예상] 표시, 할인 정보는 본문에", () => {
  const p = planForUser(user(), [ev({ status: "expected", discount: "최대 70%" })], "2026-12-09", names);
  assert.match(p[0].title, /\[예상\]/);
  assert.match(p[0].body, /최대 70%/);
});

test("push: 이미 보낸 알림은 빼고, 많으면 묶음으로", () => {
  const many = Array.from({ length: 6 }, (_, i) => ev({ id: `e${i}` }));
  const planned = planForUser(user(), many, "2026-12-09", names);
  assert.equal(finalizeForUser(planned, new Set(["e0:start:2026-12-10"])).length, MAX_PER_USER);
  const out = finalizeForUser(planned, new Set());
  assert.equal(out.length, MAX_PER_USER);
  assert.equal(out.at(-1)!.keys.length, 6 - (MAX_PER_USER - 1));
  assert.equal(out.flatMap((o) => o.keys).length, 6);
  assert.equal(finalizeForUser(planned, new Set(planned.map((p) => p.key))).length, 0);
});

test("push: 예상→확정 전환은 한 번 알리고 시작 알림과 겹치지 않는다", () => {
  const p = planForUser(user(), [ev()], "2026-12-09", names, new Set(["e1"]));
  assert.equal(p.length, 1);
  assert.equal(p[0].key, "e1:confirmed:2026-12-10");
  assert.match(p[0].title, /^확정됐어요 · /);
  assert.match(p[0].body, /내일 시작/);
  // 전환이 아니거나 아직 예상이면 확정 알림 없음
  assert.equal(planForUser(user(), [ev()], "2026-12-08", names, new Set()).length, 0);
  assert.equal(
    planForUser(user(), [ev({ status: "expected" })], "2026-12-08", names, new Set(["e1"])).length,
    0,
  );
  // 구독 안 한 브랜드는 제외
  assert.equal(planForUser(user({ brands: ["musinsa"] }), [ev()], "2026-12-08", names, new Set(["e1"])).length, 0);
});
