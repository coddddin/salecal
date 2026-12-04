import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaleEvent, Source } from "../../src/data/types";
import type { Fetcher } from "../fetch";
import type { NewsItem, NewsSearch } from "../news";
import { mostFrequent, runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const ev = (p: Partial<SaleEvent>): SaleEvent => ({
  id: "e1", brandId: "oliveyoung", title: "올영세일", start: "2026-12-01", end: "2026-12-07",
  status: "expected", sourceUrl: "https://x", verifiedAt: "", ...p,
});
const news = (items: Partial<NewsItem>[]): NewsSearch => ({
  search: async () => items.map((i, k) => ({ title: "", description: "", link: `https://n/${k}`, publisher: `p${k}`, date: "2026-11-25", ...i })),
});
const newsSrc: Source = { id: "oy-news", brandId: "oliveyoung", kind: "news", url: "https://www.oliveyoung.co.kr", query: "올영세일", eventName: "올영세일", official: false, enabled: true };
const okFetcher: Fetcher = { get: async () => "", allowed: async () => true };
const emptyStore = (events: SaleEvent[] = []) => new MemoryStore({ sources: [newsSrc], events, candidates: [], siteRequests: [], reports: {} });
const NOW = { today: "2026-11-26", now: "t" };

test("mostFrequent: 최빈값, 동률이면 먼저 나온 것, 비면 undefined", () => {
  assert.equal(mostFrequent(["a", "b", "b"]), "b");
  assert.equal(mostFrequent(["a", "b"]), "a");
  assert.equal(mostFrequent([]), undefined);
  assert.equal(mostFrequent(undefined), undefined);
});

test("할인 정보: 공지 페이지 날짜 줄 다음 줄의 '최대 70% 할인'을 등록 때 저장", async () => {
  const src: Source = { id: "oy", brandId: "oliveyoung", url: "https://oy.example/event", official: true, enabled: true };
  const html = "<body><p>올영세일 12.1(화) ~ 12.7(월)</p><p>최대 70% 할인 · 앱 쿠폰</p><p>무진장 세일 12.10 ~ 12.21</p></body>";
  const fetcher: Fetcher = { get: async () => html, allowed: async () => true };
  const store = new MemoryStore({ sources: [src], events: [], candidates: [], siteRequests: [], reports: {} });
  await runCrawl(store, { fetcher, news: { search: async () => [] } }, { today: "2026-11-20", now: "t" });
  assert.equal(store.data.events.find((x) => x.title === "올영세일")!.discount, "최대 70%");
  assert.equal(store.data.events.find((x) => x.title === "무진장 세일")!.discount, undefined); // 다음 행사 줄은 읽지 않음
});

test("할인 정보: 뉴스 묶음에서 가장 많이 나온 값, 기사에 없으면 필드 자체가 없음", async () => {
  const store = emptyStore();
  await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 1~7일, 최대 70% 할인", publisher: "a.com" },
      { title: "올영세일 내달 1~7일", description: "최대 70% 할인 행사", publisher: "b.com" },
      { title: "올영세일 내달 1~7일, 최대 50% 할인", publisher: "c.com" },
    ]),
  }, NOW);
  assert.equal(store.data.events[0].discount, "최대 70%");

  const none = emptyStore();
  await runCrawl(none, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 1~7일", publisher: "a.com" },
      { title: "올영세일 1일부터 7일까지", publisher: "b.com" },
    ]),
  }, NOW);
  assert.ok(!("discount" in none.data.events[0]));
});

test("할인 정보: 기사 본문에서 읽고, 지난해 결과 문장의 퍼센트는 무시", async () => {
  const article = `<html><body><div id="articleBody">올영세일이 12월 1일부터 7일까지 진행된다. 올영세일은 최대 60% 할인을 제공한다. 지난해 올영세일 거래액은 전년 대비 30% 증가했다. ${"가".repeat(200)}</div></body></html>`;
  const fetcher: Fetcher = { get: async () => article, allowed: async () => true };
  const store = emptyStore();
  await runCrawl(store, {
    fetcher,
    news: news([
      { title: "올영세일 개막 소식", link: "https://a.com/1", publisher: "a.com" },
      { title: "올영세일 곧 시작", link: "https://b.com/2", publisher: "b.com" },
    ]),
  }, NOW);
  assert.equal(store.data.events[0].discount, "최대 60%");
});

test("할인 정보: 확인(touch) 때 비어 있으면 채우고, 수집기가 넣은 값은 갱신, 관리자 입력은 덮어쓰지 않음", async () => {
  const items = [
    { title: "올영세일 내달 1~7일, 최대 80% 할인", publisher: "a.com" },
    { title: "올영세일 1일부터 7일까지 최대 80% 할인", publisher: "b.com" },
  ];
  const run = async (e: SaleEvent) => {
    const store = emptyStore([e]);
    await runCrawl(store, { fetcher: okFetcher, news: news(items) }, NOW);
    return store.data.events[0].discount;
  };
  const base = { status: "confirmed" as const, basis: "news" as const };
  assert.equal(await run(ev({ ...base, origin: "manual" })), "최대 80%"); // 비어 있음 → 채움
  assert.equal(await run(ev({ ...base, origin: "auto", discount: "최대 50%" })), "최대 80%"); // 수집기 값 → 갱신
  assert.equal(await run(ev({ ...base, origin: "manual", discount: "최대 90% · 앱 한정" })), "최대 90% · 앱 한정"); // 관리자 값 유지
});

test("할인 정보: 예상 일정을 확정할 때와 날짜 정정할 때도 저장", async () => {
  const pred = emptyStore([ev({ id: "pred", origin: "pattern", start: "2026-12-01", end: "2026-12-07" })]);
  await runCrawl(pred, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 2~8일 최대 70% 할인", publisher: "a.com" },
      { title: "올영세일 2일부터 8일까지 최대 70% 할인", publisher: "b.com" },
    ]),
  }, NOW);
  assert.equal(pred.data.events[0].discount, "최대 70%");

  const oy = ev({ id: "oy", status: "confirmed", origin: "auto", summary: "[a.com, b.com] 기사 제목", verifiedAt: "2026-11-30T03:00:00Z", start: "2026-11-29", end: "2026-12-07" });
  const fix = emptyStore([oy]);
  await runCrawl(fix, {
    fetcher: okFetcher,
    news: news([
      { title: "닥터지, 29일부터 7일간 12월 올영세일 참가 최대 40% 할인", publisher: "a.com", date: "2026-11-27" },
      { title: "닥터지, 29일부터 7일간 12월 올영세일 참가 최대 40% 할인", publisher: "b.com", date: "2026-11-27" },
    ]),
  }, { today: "2026-12-02", now: "2026-12-02T00:00:00Z" });
  assert.deepEqual([oy.end, oy.discount], ["2026-12-05", "최대 40%"]);
});
