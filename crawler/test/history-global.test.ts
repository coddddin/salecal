import assert from "node:assert/strict";
import { test } from "node:test";
import { BRANDS } from "../../src/data/brands";
import { HISTORY_GLOBAL } from "../../src/data/history/global";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

/** YYYY-MM-DD가 실제 달력에 있는 날짜면 UTC 자정 시각(ms), 아니면 NaN */
function dayMs(s: string): number {
  if (!ISO.test(s)) return NaN;
  const t = Date.parse(`${s}T00:00:00Z`);
  return Number.isNaN(t) || new Date(t).toISOString().slice(0, 10) !== s ? NaN : t;
}

const label = (e: (typeof HISTORY_GLOBAL)[number]) => `${e.brandId}/${e.series}/${e.start}`;

test("history-global: 데이터가 비어 있지 않다", () => {
  assert.ok(HISTORY_GLOBAL.length > 0);
});

test("history-global: 날짜 형식·순서·기간(1~60일)·연도(2022~2026)", () => {
  for (const e of HISTORY_GLOBAL) {
    const s = dayMs(e.start);
    const t = dayMs(e.end);
    assert.ok(!Number.isNaN(s), `${label(e)} start 형식`);
    assert.ok(!Number.isNaN(t), `${label(e)} end 형식`);
    assert.ok(s <= t, `${label(e)} start <= end`);
    const days = (t - s) / 86_400_000 + 1;
    assert.ok(days >= 1 && days <= 60, `${label(e)} 기간 ${days}일`);
    const year = Number(e.start.slice(0, 4));
    assert.ok(year >= 2022 && year <= 2026, `${label(e)} 연도 ${year}`);
  }
});

test("history-global: brandId는 BRANDS에 존재, series·sourceUrl·confidence 유효", () => {
  const ids = new Set(BRANDS.map((b) => b.id));
  for (const e of HISTORY_GLOBAL) {
    assert.ok(ids.has(e.brandId), `${label(e)} 알 수 없는 brandId`);
    assert.ok(e.series.trim().length > 0, `${label(e)} series 비어 있음`);
    assert.ok(["official", "press", "secondary"].includes(e.confidence), `${label(e)} confidence`);
    const u = new URL(e.sourceUrl);
    assert.ok(u.protocol === "http:" || u.protocol === "https:", `${label(e)} sourceUrl 프로토콜`);
  }
});

test("history-global: (brandId, series, start) 중복 없음", () => {
  const seen = new Set<string>();
  for (const e of HISTORY_GLOBAL) {
    const key = `${e.brandId}|${e.series}|${e.start}`;
    assert.ok(!seen.has(key), `중복: ${key}`);
    seen.add(key);
  }
});
