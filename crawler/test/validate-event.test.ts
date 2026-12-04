import assert from "node:assert/strict";
import { test } from "node:test";
import { DISCOUNT_MAX, validateEvent, type EventDraft } from "../../src/lib/validate-event";

const ok: EventDraft = {
  brandId: "oliveyoung",
  title: "올영세일",
  start: "2026-12-01",
  end: "2026-12-07",
  status: "confirmed",
  summary: "",
  discount: "",
  sourceUrl: "https://example.com",
};
const brands = new Set(["oliveyoung"]);

test("일정 검증: 할인 정보는 비워도 되고, 40자까지 허용", () => {
  assert.deepEqual(validateEvent(ok, brands), {});
  assert.deepEqual(validateEvent({ ...ok, discount: "최대 80% · 장바구니 쿠폰 10%" }, brands), {});
  assert.deepEqual(validateEvent({ ...ok, discount: "가".repeat(DISCOUNT_MAX) }, brands), {});
});

test("일정 검증: 할인 정보 40자 초과는 오류 (앞뒤 공백은 세지 않음)", () => {
  assert.equal(validateEvent({ ...ok, discount: "가".repeat(DISCOUNT_MAX + 1) }, brands).discount, "40자 이내로 써 주세요.");
  assert.deepEqual(validateEvent({ ...ok, discount: `  ${"가".repeat(DISCOUNT_MAX)}  ` }, brands), {});
});
