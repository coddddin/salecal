import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaleEvent, Source } from "../../src/data/types";
import { classify } from "../classify";
import { extractEvents } from "../extract";
import { parseRobots, pathAllowed, type Fetcher } from "../fetch";
import { htmlToText } from "../html";
import { runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const T = "2026-11-20";
const pick = (text: string, today = T) => extractEvents(text, today).map(({ title, start, end, hasKeyword }) => ({ title, start, end, hasKeyword }));

test("한국어: 점 형식 + 요일, 제목이 같은 줄", () => {
  assert.deepEqual(pick("올영세일 12.1(화) ~ 12.7(월)"), [{ title: "올영세일", start: "2026-12-01", end: "2026-12-07", hasKeyword: true }]);
});

test("한국어: 연도 포함, 제목은 윗줄", () => {
  assert.deepEqual(pick("무진장 겨울 블랙프라이데이\n기간: 2026.12.10 - 2026.12.21"), [
    { title: "무진장 겨울 블랙프라이데이", start: "2026-12-10", end: "2026-12-21", hasKeyword: true },
  ]);
});

test("한국어: 해 넘김 + 'N일' 생략형", () => {
  assert.deepEqual(pick("연말 특가 12월 28일 ~ 1월 3일"), [{ title: "연말 특가", start: "2026-12-28", end: "2027-01-03", hasKeyword: true }]);
  assert.deepEqual(pick("홈파티 세일 12월 5일~12일"), [{ title: "홈파티 세일", start: "2026-12-05", end: "2026-12-12", hasKeyword: true }]);
});

test("영어: Steam 형식", () => {
  assert.deepEqual(pick("Steam Winter Sale: December 18 - January 5", "2026-12-01"), [
    { title: "Steam Winter Sale", start: "2026-12-18", end: "2027-01-05", hasKeyword: true },
  ]);
  assert.deepEqual(pick("Spring Fest Mar 16th - 23rd", "2026-12-01"), [{ title: "Spring Fest", start: "2027-03-16", end: "2027-03-23", hasKeyword: true }]);
});

test("영어: Steamworks 일정 표 형식 (연도 포함, 구분자 |)", () => {
  assert.deepEqual(pick("Winter Sale | December 17, 2026 - January 4, 2027\nAuto-Battler RPG Fest | Nov 16 - Nov 23", "2026-12-01"), [
    { title: "Winter Sale", start: "2026-12-17", end: "2027-01-04", hasKeyword: true },
    { title: "Auto Battler RPG Fest", start: "2026-11-16", end: "2026-11-23", hasKeyword: true },
  ]);
});

test("날짜가 아닌 것은 무시", () => {
  assert.deepEqual(pick("고객센터 1588-1234 운영 10:00~18:00"), []);
  assert.deepEqual(pick("2/30 ~ 3/2 세일"), []);
});

test("HTML → 텍스트 (스크립트 제거, 블록 단위 줄바꿈)", () => {
  const text = htmlToText("<body><script>x=1</script><ul><li>겨울 세일</li><li>12.1~12.7</li></ul></body>");
  assert.equal(text, "겨울 세일\n12.1~12.7");
});

test("robots.txt", () => {
  const rules = parseRobots("User-agent: *\nDisallow: /cart\nDisallow: /*?q=\n\nUser-agent: OtherBot\nDisallow: /");
  assert.ok(pathAllowed(rules, "/event/list"));
  assert.ok(!pathAllowed(rules, "/cart/1"));
  assert.ok(!pathAllowed(rules, "/search?q=x"));
  assert.ok(!pathAllowed(parseRobots("User-agent: SalecalBot\nDisallow: /"), "/"));
});

const ev = (p: Partial<SaleEvent>): SaleEvent => ({
  id: "e1", brandId: "oliveyoung", title: "올영세일", start: "2026-12-01", end: "2026-12-07",
  status: "expected", sourceUrl: "https://x", verifiedAt: "", ...p,
});
const X = { title: "올영세일", start: "2026-12-01", end: "2026-12-07", snippet: "", hasKeyword: true };

test("분류: 공식 + 새 일정 → 자동 등록 / 비공식 → 후보", () => {
  assert.equal(classify(X, { brandId: "oliveyoung", official: true, today: T, existing: [] }).kind, "create");
  assert.equal(classify(X, { brandId: "oliveyoung", official: false, today: T, existing: [] }).kind, "candidate");
  assert.equal(classify({ ...X, hasKeyword: false }, { brandId: "oliveyoung", official: true, today: T, existing: [] }).kind, "candidate");
});

test("분류: 예상 일정 확정, 확정 일정 날짜 충돌, 끝난 행사, 너무 긴 기간", () => {
  assert.deepEqual(classify(X, { brandId: "oliveyoung", official: true, today: T, existing: [ev({})] }), { kind: "confirm", eventId: "e1" });
  assert.equal(classify({ ...X, end: "2026-12-08" }, { brandId: "oliveyoung", official: true, today: T, existing: [ev({ status: "confirmed" })] }).kind, "candidate");
  assert.equal(classify(X, { brandId: "oliveyoung", official: true, today: T, existing: [ev({ status: "confirmed" })] }).kind, "touch");
  assert.equal(classify(X, { brandId: "oliveyoung", official: true, today: "2026-12-10", existing: [] }).kind, "skip");
  assert.equal(classify({ ...X, end: "2027-03-01" }, { brandId: "oliveyoung", official: true, today: T, existing: [] }).kind, "skip");
});

test("파이프라인: 자동 등록·확정·후보·변화 없음·신고 숨김·사이트 요청", async () => {
  const pages: Record<string, string> = {
    "https://oy.example/event": "<ul><li>올영세일 12.1(화) ~ 12.7(월)</li></ul>",
    "https://steam.example/sales": "<p>Steam Winter Sale: December 18 - January 5</p>",
    "https://blog.example/post": "<p>무신사 신년 클리어런스 1.2 ~ 1.8</p>",
    "https://newshop.example/": '<a href="/event/list">이벤트</a>',
    "https://newshop.example/event/list": "<p>뉴샵 연말 페스타 12.20~12.27</p>",
  };
  const fetcher: Fetcher = {
    async get(u) {
      if (!(u in pages)) throw new Error("HTTP 404");
      return pages[u];
    },
    async allowed() {
      return true;
    },
  };
  const src = (id: string, brandId: string, url: string, official: boolean): Source => ({ id, brandId, url, official, enabled: true });
  const store = new MemoryStore({
    sources: [
      src("oy", "oliveyoung", "https://oy.example/event", true),
      src("steam", "steam", "https://steam.example/sales", true),
      src("blog", "musinsa", "https://blog.example/post", false),
      src("gone", "kurly", "https://gone.example/", true),
    ],
    events: [ev({ id: "oy-dec", sample: true }), ev({ id: "bad", brandId: "coupang", title: "틀린 일정", start: "2026-12-20", end: "2026-12-22" })],
    candidates: [],
    siteRequests: [{ id: "newshop.example", url: "https://newshop.example/", host: "newshop.example", voters: ["u1"], votes: 1, status: "pending", createdAt: "" }],
    reports: { bad: 3 },
  });

  const s1 = await runCrawl(store, fetcher, { today: T, now: "2026-11-20T00:00:00Z" });
  assert.deepEqual(s1.confirmed, ["oy-dec"]);
  assert.equal(store.data.events.find((e) => e.id === "oy-dec")!.status, "confirmed");
  assert.equal(store.data.events.find((e) => e.id === "oy-dec")!.sample, false); // 공식 확인되면 예시 표시 해제
  assert.equal(s1.created.length, 1);
  assert.equal(store.data.events.find((e) => e.origin === "auto")!.title, "Steam Winter Sale");
  assert.equal(s1.candidates, 1);
  assert.equal(store.data.candidates[0].reason, "공식 출처가 아님");
  assert.match(s1.sources.find((x) => x.id === "gone")!.status, /error/);
  assert.deepEqual(s1.hidden, ["bad"]);
  assert.deepEqual(s1.siteRequests, [{ id: "newshop.example", status: "ready" }]);
  assert.equal(store.data.siteRequests[0].test!.pages.find((p) => p.found > 0)!.url, "https://newshop.example/event/list");

  const s2 = await runCrawl(store, fetcher, { today: T, now: "2026-11-20T09:00:00Z" });
  assert.ok(s2.sources.filter((x) => x.id !== "gone").every((x) => x.status === "unchanged"));
  assert.equal(s2.created.length + s2.candidates, 0);
});
