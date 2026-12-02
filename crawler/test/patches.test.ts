import assert from "node:assert/strict";
import { test } from "node:test";
import type { Source } from "../../src/data/types";
import { DEFAULT_SOURCES } from "../../src/data/sources";
import { DEFAULT_PATCHES, syncDefaults } from "../defaults";
import type { Fetcher } from "../fetch";
import { findLinksByText } from "../html";
import { runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

test("기본값 패치: 한 번만 적용, 재실행은 변화 없음, 관리자가 나중에 고친 값은 유지", async () => {
  const old: Source = { id: "cp", brandId: "coupang", kind: "page", url: "https://news.coupang.com/", follow: true, query: "쿠가세", eventName: "쿠가세", official: true, enabled: true, lastHash: "abc" };
  const store = new MemoryStore({ sources: [old], events: [], candidates: [], siteRequests: [], reports: {} });
  await syncDefaults(store);
  const patched = store.data.sources.find((s) => s.id === "cp")!;
  assert.equal(patched.url, "https://news.coupang.com/?s={q}");
  assert.equal(patched.lastHash, ""); // 주소가 바뀌면 해시 비움
  assert.ok(store.data.applied!.includes(`patch:${DEFAULT_PATCHES[0].id}`));

  // 관리자가 이후 직접 고침 → 재실행해도 그대로
  await store.updateSource("cp", { url: "https://news.coupang.com/custom", lastHash: "keep" });
  await syncDefaults(store);
  const again = store.data.sources.find((s) => s.id === "cp")!;
  assert.equal(again.url, "https://news.coupang.com/custom");
  assert.equal(again.lastHash, "keep");

  // 새 설치: 기본값 자체가 패치된 값
  const fresh = DEFAULT_SOURCES.filter((s) => s.follow).map((s) => s.url);
  assert.ok(fresh.includes("https://news.coupang.com/?s={q}") && fresh.includes("https://newsroom.musinsa.com/newsroom-menu"));
  assert.ok(!fresh.includes("https://news.coupang.com/") && !fresh.includes("https://newsroom.musinsa.com/"));
});

test("목록 링크: title 속성·카드 안 글자로도 일치, 다른 카드는 불일치", () => {
  const html = `<ul>
    <li class="card"><a href="/a/1" title="무진장 여름 개최"><img src="x"></a></li>
    <li><a href="/a/2"><img src="y"></a><h3>무진 장 겨울 세일</h3></li>
    <li><a href="/a/3">다른 소식</a><p>신상품</p></li></ul>`;
  assert.deepEqual(findLinksByText(html, "https://nr.example/list", "무진장"), ["https://nr.example/a/1", "https://nr.example/a/2"]);
});

test("뉴스룸 검색 주소: {q}를 검색어로 바꿔 목록을 열고, 403이면 안내 문구", async () => {
  const list = `<ul><li><a href="/archives/1/">쿠가세 4월 27일부터 14일간</a></li></ul>`;
  const opened: string[] = [];
  const checked: string[] = [];
  const fetcher: Fetcher = {
    get: async (u) => {
      opened.push(u);
      if (u.includes("403")) throw new Error("HTTP 403");
      return u.includes("?s=")
        ? list
        : `<html><head><meta property="article:published_time" content="2027-04-20T09:00:00+09:00"></head><body><div id="articleBody">쿠팡이 쿠가세를 27일부터 14일간 진행한다.</div></body></html>`;
    },
    allowed: async (u) => (checked.push(u), true),
  };
  const src: Source = { id: "cp", brandId: "coupang", url: "https://news.coupang.com/?s={q}", official: true, enabled: true, follow: true, query: "쿠가세", eventName: "쿠가세" };
  const bad: Source = { id: "bad", brandId: "coupang", url: "https://x.example/403", official: true, enabled: true, follow: true, query: "쿠가세" };
  const plain: Source = { id: "plain", brandId: "coupang", url: "https://y.example/403", official: true, enabled: true };
  const store = new MemoryStore({ sources: [src, bad, plain], events: [], candidates: [], siteRequests: [], reports: {} });
  await runCrawl(store, { fetcher, news: { search: async () => [] } }, { today: "2027-04-21", now: "t" });
  const q = encodeURIComponent("쿠가세");
  assert.equal(opened[0], `https://news.coupang.com/?s=${q}`);
  assert.equal(checked[0], `https://news.coupang.com/?s=${q}`);
  assert.ok(opened.includes("https://news.coupang.com/archives/1/")); // 상대 링크는 치환된 목록 주소 기준
  assert.equal(store.data.sources.find((s) => s.id === "bad")!.lastError, "HTTP 403 (봇 차단 가능성: '브라우저로 열기'를 켜 보세요)");
  assert.equal(store.data.sources.find((s) => s.id === "plain")!.lastError, "HTTP 403");
});
