import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaleEvent } from "../../src/data/types";
import { isFeedToken, newFeedToken } from "../../src/lib/feed-token";
import { buildCalendar, escapeText, foldLine, toAlarmDays, valarms } from "../../src/lib/ics";

const bytes = (s: string) => new TextEncoder().encode(s).length;

const ev = (over: Partial<SaleEvent> = {}): SaleEvent => ({
  id: "e1",
  brandId: "oliveyoung",
  title: "올영세일",
  start: "2026-12-01",
  end: "2026-12-07",
  status: "confirmed",
  sourceUrl: "https://example.com/a",
  verifiedAt: "2026-11-30T00:00:00Z",
  ...over,
});

test("ics: 텍스트 이스케이프 (\\ ; , 줄바꿈, 제어 문자)", () => {
  assert.equal(escapeText("a\\b;c,d\ne\r\nf"), "a\\\\b\\;c\\,d\\ne\\nf");
  assert.equal(escapeText("x\u0007y\tz"), "xy\tz");
  assert.equal(escapeText("한글 그대로"), "한글 그대로");
});

test("ics: 75옥텟 이하 줄은 그대로", () => {
  const line = "SUMMARY:" + "a".repeat(67);
  assert.equal(bytes(line), 75);
  assert.equal(foldLine(line), line);
});

test("ics: 긴 ASCII 줄 접기 — 각 줄 75옥텟 이하, 펼치면 원문", () => {
  const line = "DESCRIPTION:" + "x".repeat(200);
  const folded = foldLine(line);
  const parts = folded.split("\r\n");
  assert.ok(parts.length > 1);
  assert.equal(bytes(parts[0]), 75);
  for (const p of parts.slice(1)) assert.ok(p.startsWith(" "));
  for (const p of parts) assert.ok(bytes(p) <= 75);
  assert.equal(folded.replace(/\r\n /g, ""), line);
});

test("ics: 한글·이모지는 글자 중간에서 자르지 않음", () => {
  const line = "SUMMARY:" + "세일🎉".repeat(30);
  const folded = foldLine(line);
  const parts = folded.split("\r\n");
  for (const p of parts) {
    assert.ok(bytes(p) <= 75, `${bytes(p)} > 75`);
    assert.ok(!p.includes("�"));
  }
  assert.equal(folded.replace(/\r\n /g, ""), line);
});

test("ics: 알림 — 시작 n일 전, 3일 이상이면 종료 전날 알림 추가", () => {
  const a = valarms(ev(), "올영세일", 1);
  assert.equal(a.length, 2);
  assert.ok(a[0].includes("TRIGGER:-P1D"));
  assert.ok(a[0].includes("ACTION:DISPLAY"));
  // 12/1 시작, 12/7 종료 → 종료 전날(12/6) 0시 = 시작 + 5일
  assert.ok(a[1].includes("TRIGGER:P5D"));
  assert.ok(a[1].some((l) => l.startsWith("DESCRIPTION:곧 종료")));
  for (const block of a) {
    assert.equal(block[0], "BEGIN:VALARM");
    assert.equal(block.at(-1), "END:VALARM");
  }
});

test("ics: 알림 — 당일·3일 전, 2일 이하 세일은 종료 알림 없음", () => {
  assert.ok(valarms(ev({ end: "2026-12-01" }), "t", 0)[0].includes("TRIGGER:PT0S"));
  assert.ok(valarms(ev(), "t", 3)[0].includes("TRIGGER:-P3D"));
  assert.equal(valarms(ev({ end: "2026-12-02" }), "t", 1).length, 1); // 2일
  const three = valarms(ev({ end: "2026-12-03" }), "t", 1); // 3일 → 12/2 = 시작 + 1일
  assert.equal(three.length, 2);
  assert.ok(three[1].includes("TRIGGER:P1D"));
});

test("ics: 알림 일수 정규화", () => {
  assert.equal(toAlarmDays(3), 3);
  assert.equal(toAlarmDays(0), 0);
  assert.equal(toAlarmDays(7), 7);
  assert.equal(toAlarmDays(2), 2);
  assert.equal(toAlarmDays(5), 1);
  assert.equal(toAlarmDays("3"), 1);
});

test("ics: 캘린더 전체 — CRLF, 알림 포함 여부, 접힌 줄", () => {
  const long = ev({ summary: "가".repeat(60), title: "블랙프라이데이, 최대 80%; 할인" });
  const withAlarm = buildCalendar([long], { oliveyoung: "올리브영" }, { alarmDays: 1, now: new Date("2026-12-02T00:00:00Z") });
  assert.ok(withAlarm.startsWith("BEGIN:VCALENDAR\r\n"));
  assert.ok(withAlarm.endsWith("END:VCALENDAR\r\n"));
  assert.ok(!/[^\r]\n/.test(withAlarm));
  for (const l of withAlarm.split("\r\n")) assert.ok(bytes(l) <= 75);
  assert.equal((withAlarm.match(/BEGIN:VALARM/g) ?? []).length, 2);
  assert.ok(withAlarm.includes("SUMMARY:올리브영 블랙프라이데이\\, 최대 80%\\; 할인"));
  assert.ok(withAlarm.includes("DTSTAMP:20261202T000000Z"));

  const plain = buildCalendar([long], {});
  assert.ok(!plain.includes("VALARM"));
});

test("피드 토큰: 32글자 base64url, 매번 다름", () => {
  const a = newFeedToken();
  const b = newFeedToken();
  assert.match(a, /^[A-Za-z0-9_-]{32}$/);
  assert.notEqual(a, b);
  assert.ok(isFeedToken(a));
  assert.ok(!isFeedToken("short"));
  assert.ok(!isFeedToken("../../events/abcdefghijklmnopqrstuvwxyz"));
  assert.ok(!isFeedToken(null));
});

test("ics: 할인 정보는 SUMMARY 끝(' · 최대 70%')과 DESCRIPTION에 들어감, 없으면 그대로", () => {
  const names = { oliveyoung: "올리브영" };
  const withDiscount = buildCalendar([ev({ discount: "최대 70%", summary: "겨울 정기 세일" })], names, { now: new Date("2026-12-02T00:00:00Z") }).replace(/\r\n /g, "");
  assert.ok(withDiscount.includes("SUMMARY:올리브영 올영세일 · 최대 70%\r\n"));
  assert.ok(withDiscount.includes("DESCRIPTION:할인: 최대 70%\\n겨울 정기 세일\\n출처: https://example.com/a"));

  const comma = buildCalendar([ev({ discount: "최대 80% · 장바구니 쿠폰 10%" })], names).replace(/\r\n /g, "");
  assert.ok(comma.includes("SUMMARY:올리브영 올영세일 · 최대 80% · 장바구니 쿠폰 10%\r\n"));

  const plain = buildCalendar([ev()], names).replace(/\r\n /g, "");
  assert.ok(plain.includes("SUMMARY:올리브영 올영세일\r\n"));
  assert.ok(!plain.includes("할인:"));
  assert.ok(plain.includes("DESCRIPTION:출처: https://example.com/a"));
});
