import assert from "node:assert/strict";
import { test } from "node:test";
import { BRANDS } from "../../src/data/brands";
import { HISTORY_KOREA } from "../../src/data/history/korea";

const ISO = /^\d{4}-\d{2}-\d{2}$/;
const toMs = (s: string) => Date.parse(`${s}T00:00:00Z`);
const isValidDate = (s: string) => ISO.test(s) && new Date(toMs(s)).toISOString().slice(0, 10) === s;
const label = (e: (typeof HISTORY_KOREA)[number]) => `${e.brandId} / ${e.series} / ${e.start}`;

test("HISTORY_KOREA: 한 건 이상 있다", () => {
  assert.ok(HISTORY_KOREA.length > 0);
});

test("HISTORY_KOREA: 날짜는 실제 있는 ISO(YYYY-MM-DD)이고 start <= end", () => {
  for (const e of HISTORY_KOREA) {
    assert.ok(isValidDate(e.start), `start 형식 오류: ${label(e)}`);
    assert.ok(isValidDate(e.end), `end 형식 오류: ${label(e)}`);
    assert.ok(e.start <= e.end, `start > end: ${label(e)}`);
  }
});

test("HISTORY_KOREA: 기간은 1~60일, 시작 연도는 2022~2026", () => {
  for (const e of HISTORY_KOREA) {
    const days = (toMs(e.end) - toMs(e.start)) / 86_400_000 + 1;
    assert.ok(days >= 1 && days <= 60, `기간 ${days}일: ${label(e)}`);
    const year = Number(e.start.slice(0, 4));
    assert.ok(year >= 2022 && year <= 2026, `연도 범위 밖: ${label(e)}`);
  }
});

test("HISTORY_KOREA: brandId는 BRANDS에 있고 sourceUrl은 http(s), 신뢰도 값이 올바르다", () => {
  const ids = new Set(BRANDS.map((b) => b.id));
  for (const e of HISTORY_KOREA) {
    assert.ok(ids.has(e.brandId), `없는 brandId: ${label(e)}`);
    assert.ok(e.series.trim().length > 0, `series 비어 있음: ${label(e)}`);
    assert.match(e.sourceUrl, /^https?:\/\//, `sourceUrl 형식 오류: ${label(e)}`);
    assert.ok(["official", "press", "secondary"].includes(e.confidence), `confidence 오류: ${label(e)}`);
  }
});

test("HISTORY_KOREA: endEstimated 항목에는 설명(note)이 있다", () => {
  for (const e of HISTORY_KOREA) {
    if (e.endEstimated) assert.ok(e.note && e.note.length > 0, `note 없음: ${label(e)}`);
  }
});

test("HISTORY_KOREA: (brandId, series, start) 중복이 없다", () => {
  const seen = new Set<string>();
  for (const e of HISTORY_KOREA) {
    const key = `${e.brandId}|${e.series}|${e.start}`;
    assert.ok(!seen.has(key), `중복: ${label(e)}`);
    seen.add(key);
  }
});

test("HISTORY_KOREA: 같은 시리즈의 회차는 서로 겹치지 않는다", () => {
  const byKey = new Map<string, typeof HISTORY_KOREA>();
  for (const e of HISTORY_KOREA) {
    const k = `${e.brandId}|${e.series}`;
    byKey.set(k, [...(byKey.get(k) ?? []), e]);
  }
  for (const list of byKey.values()) {
    const sorted = [...list].sort((a, b) => a.start.localeCompare(b.start));
    for (let i = 1; i < sorted.length; i++) {
      assert.ok(sorted[i - 1].end < sorted[i].start, `겹침: ${label(sorted[i - 1])} ~ ${label(sorted[i])}`);
    }
  }
});

test("HISTORY_KOREA: brandId, series, start 순으로 정렬되어 있다", () => {
  for (let i = 1; i < HISTORY_KOREA.length; i++) {
    const a = HISTORY_KOREA[i - 1];
    const b = HISTORY_KOREA[i];
    const ka = `${a.brandId}\u0000${a.series}\u0000${a.start}`;
    const kb = `${b.brandId}\u0000${b.series}\u0000${b.start}`;
    assert.ok(ka < kb, `정렬 순서 오류: ${label(a)} -> ${label(b)}`);
  }
});
