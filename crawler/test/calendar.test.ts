import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaleEvent } from "../../src/data/types";
import { layoutWeek } from "../../src/lib/calendar";

const week = ["2026-12-06", "2026-12-07", "2026-12-08", "2026-12-09", "2026-12-10", "2026-12-11", "2026-12-12"];

const ev = (id: string, start: string, end: string, status: SaleEvent["status"] = "confirmed"): SaleEvent => ({
  id,
  brandId: "oliveyoung",
  title: id,
  start,
  end,
  status,
  sourceUrl: "https://example.com",
  verifiedAt: "2026-12-01T00:00:00Z",
});

const laneOf = (w: ReturnType<typeof layoutWeek>, id: string) => w.bars.find((b) => b.event.id === id)?.lane;

test("layoutWeek: 확정 일정이 예상 일정보다 위쪽 레인", () => {
  const w = layoutWeek(week, [ev("exp", "2026-12-06", "2026-12-12", "expected"), ev("conf", "2026-12-08", "2026-12-09")], 4);
  assert.equal(laneOf(w, "conf"), 0);
  assert.equal(laneOf(w, "exp"), 1);
});

test("layoutWeek: 같은 상태면 시작이 빠른 순, 같으면 긴 것 먼저", () => {
  const w = layoutWeek(week, [ev("b", "2026-12-07", "2026-12-08"), ev("a", "2026-12-06", "2026-12-07"), ev("c", "2026-12-07", "2026-12-12")], 4);
  assert.equal(laneOf(w, "a"), 0);
  assert.equal(laneOf(w, "c"), 1);
  assert.equal(laneOf(w, "b"), 2);
});

test("layoutWeek: 레인이 모자라면 예상 일정이 먼저 숨겨짐", () => {
  const w = layoutWeek(week, [ev("exp", "2026-12-06", "2026-12-06", "expected"), ev("c1", "2026-12-06", "2026-12-06"), ev("c2", "2026-12-06", "2026-12-06")], 2);
  assert.equal(w.bars.length, 2);
  assert.equal(w.hidden["2026-12-06"], 1);
  assert.equal(laneOf(w, "exp"), undefined);
});
