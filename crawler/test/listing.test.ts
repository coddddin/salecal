import assert from "node:assert/strict";
import { test } from "node:test";
import { BRANDS } from "../../src/data/brands";
import { DEFAULT_SOURCES, LISTING_SOURCES_BLOCKED } from "../../src/data/sources";
import type { SaleEvent, Source } from "../../src/data/types";
import { OBSOLETE_SOURCE_KEYS, sourceKey } from "../defaults";
import type { Fetcher } from "../fetch";
import { judgeCard, parseListingCards, type ListingCard } from "../listing";
import { LISTING_MAX_CREATE_PER_SOURCE, LISTING_MAX_PAGES_PER_RUN, runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const TODAY = "2026-12-03";
const LIST_URL = "https://www.gmarket.co.kr/n/event";
const G = { aliases: ["G마켓", "지마켓", "Gmarket"], known: ["빅스마일데이", "빅스마일데이 (5월)"] };

/** 그럴듯한 공식몰 기획전·이벤트 목록 (머리말·꼬리말 메뉴, 여러 카드 모양) */
const LIST_HTML = `<!doctype html><html><head><title>이벤트/기획전</title></head><body>
<header id="header"><nav><a href="/login">로그인</a> <a href="/n/event">이벤트</a> <a href="/n/event?tab=2">기획전 12.1~12.31</a></nav></header>
<main>
<h2>진행 중인 이벤트</h2>
<ul class="event-list">
  <!-- 링크 하나가 카드 전체를 감쌈, 제목은 이미지 alt -->
  <li><a href="/n/event/101?ref=list"><img src="a.jpg" alt="12월 월첫세일"><p class="date">2026.12.01 ~ 2026.12.07</p></a></li>
  <!-- 이미지 링크 + 제목 링크(같은 주소), 기간은 링크 밖 -->
  <li><a href="/n/event/102"><img src="b.jpg"></a><div class="info"><a href="/n/event/102"><strong class="tit">매일 출석체크 쿠폰 받기</strong></a><span>2026.12.01 ~ 2026.12.31</span></div></li>
  <!-- 배지 + 제목 + 요일 붙은 기간 -->
  <li><a href="/n/event/103"><span class="badge">D-3</span><span class="title">빅스마일데이 앵콜</span><span class="period">12.10(목) ~ 12.20(일)</span></a></li>
  <!-- 자바스크립트로 여는 카드 (링크 없음) -->
  <li onclick="goEvent(104)"><div class="tit">연말 블랙위크</div><div class="term">12월 15일 ~ 12월 22일</div></li>
  <li><a href="/n/event/105"><span class="title">스마일클럽 상시 기획전</span><span>2026.01.01 ~ 2026.12.31</span></a></li>
  <li><a href="/n/event/106"><span class="title">겨울 아우터 페스타</span><span>2026.11.20 ~ 2027.02.28</span></a></li>
  <li><a href="/n/event/107"><span class="title">블랙프라이데이 세일</span><span>2026.11.20 ~ 2026.11.30</span></a></li>
  <li><a href="/n/event/108"><span class="title">신년 럭키드로우 응모</span><span>2026.12.20 ~ 2026.12.31</span></a></li>
  <li><a href="/n/event/109"><span class="title">가전 브랜드 모음</span><span>2026.12.05 ~ 2026.12.11</span></a></li>
  <li><a href="/n/event/110"><span class="title">삼성 갤럭시 특가</span></a></li>
</ul>
</main>
<footer id="footer"><a href="/terms">이용약관</a></footer>
</body></html>`;

const byTitle = (cards: ListingCard[], t: string) => cards.find((c) => c.title === t);

test("parseListingCards: 여러 모양의 카드에서 제목·기간·링크를 뽑고 메뉴는 버린다", () => {
  const cards = parseListingCards(LIST_HTML, LIST_URL);
  assert.deepEqual(byTitle(cards, "12월 월첫세일"), { title: "12월 월첫세일", period: "2026.12.01 ~ 2026.12.07", link: "https://www.gmarket.co.kr/n/event/101?ref=list" });
  assert.deepEqual(byTitle(cards, "매일 출석체크 쿠폰 받기"), { title: "매일 출석체크 쿠폰 받기", period: "2026.12.01 ~ 2026.12.31", link: "https://www.gmarket.co.kr/n/event/102" });
  assert.equal(byTitle(cards, "빅스마일데이 앵콜")?.period, "12.10(목) ~ 12.20(일)"); // 배지 "D-3"는 제목이 아님
  // 링크 없는 카드는 목록 주소로
  assert.deepEqual(byTitle(cards, "연말 블랙위크"), { title: "연말 블랙위크", period: "12월 15일 ~ 12월 22일", link: LIST_URL });
  assert.equal(byTitle(cards, "삼성 갤럭시 특가")?.period, "");
  // 머리말·꼬리말 메뉴는 카드가 아님
  assert.ok(!cards.some((c) => /로그인|이용약관|이벤트$/.test(c.title)), JSON.stringify(cards.map((c) => c.title)));
  assert.equal(cards.length, 10);
});

test("parseListingCards: cardSelector가 있으면 그 카드만", () => {
  const cards = parseListingCards(LIST_HTML, LIST_URL, { cardSelector: "li[onclick]" });
  assert.deepEqual(cards.map((c) => c.title), ["연말 블랙위크"]);
});

test("judgeCard: 비세일(쿠폰·응모·출석)·상시·60일 초과·끝난 카드는 거른다", () => {
  const cards = parseListingCards(LIST_HTML, LIST_URL);
  const j = (t: string) => judgeCard(byTitle(cards, t)!, TODAY, G).kind;
  assert.equal(j("매일 출석체크 쿠폰 받기"), "non-sale");
  assert.equal(j("신년 럭키드로우 응모"), "non-sale");
  assert.equal(j("스마일클럽 상시 기획전"), "always");
  assert.equal(j("겨울 아우터 페스타"), "too-long");
  assert.equal(j("블랙프라이데이 세일"), "ended");
  assert.equal(j("삼성 갤럭시 특가"), "no-period");
});

test("judgeCard: 기간 파싱 (연도 있는 점 표기, 요일 붙은 월.일, 한글 월일)", () => {
  const cards = parseListingCards(LIST_HTML, LIST_URL);
  assert.deepEqual(judgeCard(byTitle(cards, "12월 월첫세일")!, TODAY, G), { kind: "new", name: "월첫세일", start: "2026-12-01", end: "2026-12-07", sure: true });
  assert.deepEqual(judgeCard(byTitle(cards, "연말 블랙위크")!, TODAY, G), { kind: "new", name: "연말 블랙위크", start: "2026-12-15", end: "2026-12-22", sure: true });
  // 세일 이름 모양이 아니면 sure=false (승인 대기)
  assert.deepEqual(judgeCard(byTitle(cards, "가전 브랜드 모음")!, TODAY, G), { kind: "new", name: "가전 브랜드 모음", start: "2026-12-05", end: "2026-12-11", sure: false });
  // 시각이 붙은 기간, 연말을 넘는 기간
  const card = (period: string): ListingCard => ({ title: "홀리데이 세일", period, link: LIST_URL });
  assert.deepEqual(judgeCard(card("2026.12.24 10:00 ~ 2027.01.03 23:59"), TODAY, G), { kind: "new", name: "홀리데이 세일", start: "2026-12-24", end: "2027-01-03", sure: true });
  assert.equal(judgeCard(card("12/28~1/4"), TODAY, G).kind, "new");
});

test("judgeCard: 이미 아는 행사 이름(과거 기록·패턴·일정 제목)은 새 행사가 아님", () => {
  const cards = parseListingCards(LIST_HTML, LIST_URL);
  assert.deepEqual(judgeCard(byTitle(cards, "빅스마일데이 앵콜")!, TODAY, G).kind, "new"); // '앵콜'은 다른 이름
  const known = (title: string) => judgeCard({ title, period: "12.10(목) ~ 12.20(일)", link: LIST_URL }, TODAY, G);
  assert.deepEqual(known("G마켓 빅스마일데이"), { kind: "known", name: "빅스마일데이" });
  assert.deepEqual(known("2026 빅스마일데이"), { kind: "known", name: "빅스마일데이" });
});

// ── 수집 파이프라인 ──

const listingSource = (extra: Partial<Source> = {}): Source => ({
  id: "gm-list",
  brandId: "gmarket",
  kind: "listing",
  url: LIST_URL,
  official: true,
  enabled: true,
  ...extra,
});
const noNews = { search: async () => [] };
const fetcherOf = (pages: Record<string, string | Error>, blocked: string[] = []): Fetcher & { opened: string[] } => {
  const opened: string[] = [];
  return {
    opened,
    allowed: async (u) => !blocked.some((b) => u.startsWith(b)),
    get: async (u) => {
      opened.push(u);
      const p = pages[u];
      if (p instanceof Error) throw p;
      if (p === undefined) throw new Error("HTTP 404");
      return p;
    },
  };
};
const storeWith = (sources: Source[], events: SaleEvent[] = []) =>
  new MemoryStore({ sources, events, candidates: [], siteRequests: [], reports: {} });

test("기획전 목록: 공식몰 새 행사는 basis page로 등록, 애매한 카드는 승인 대기, 아는 행사·비세일은 건너뜀", async () => {
  const known: SaleEvent = {
    id: "bsd",
    brandId: "gmarket",
    title: "빅스마일데이",
    start: "2026-11-02",
    end: "2026-11-13",
    status: "confirmed",
    sourceUrl: "https://www.etnews.com/x",
    verifiedAt: "2026-11-02T00:00:00Z",
  };
  const store = storeWith([listingSource()], [known]);
  const fetcher = fetcherOf({ [LIST_URL]: LIST_HTML });
  const s = await runCrawl(store, { fetcher, news: noNews }, { today: TODAY, now: "t" });
  assert.deepEqual(fetcher.opened, [LIST_URL]); // 카드마다 열지 않음 (기간이 목록에 있음)

  const created = store.data.events.filter((e) => e.origin === "auto");
  const wolchot = created.find((e) => e.title === "월첫세일");
  assert.ok(wolchot, JSON.stringify(created));
  assert.equal(wolchot.basis, "page");
  assert.equal(wolchot.start, "2026-12-01");
  assert.equal(wolchot.end, "2026-12-07");
  assert.equal(wolchot.sourceUrl, "https://www.gmarket.co.kr/n/event/101?ref=list");
  // 본문 전체는 저장하지 않는다: 요약은 행사 이름·기간 문구만
  assert.ok((wolchot.summary ?? "").length <= 120);
  assert.ok(!/로그인|이용약관/.test(wolchot.summary ?? ""));
  assert.ok(created.some((e) => e.title === "연말 블랙위크" && e.start === "2026-12-15"));
  assert.ok(s.discovered.some((d) => d.name === "월첫세일"));
  // 세일 이름 모양이 아닌 카드는 승인 대기
  assert.ok(store.data.candidates.some((c) => c.title === "가전 브랜드 모음" && /기획전 목록/.test(c.reason)));
  // 비세일·상시·끝난 행사는 어디에도 없다
  const all = [...store.data.events.map((e) => e.title), ...store.data.candidates.map((c) => c.title)];
  for (const t of ["매일 출석체크 쿠폰 받기", "신년 럭키드로우 응모", "스마일클럽 상시 기획전", "겨울 아우터 페스타", "블랙프라이데이 세일"]) {
    assert.ok(!all.includes(t), t);
  }
  assert.ok(!all.some((x) => /쿠폰|응모|상시|아우터|블랙프라이데이/.test(x)), JSON.stringify(all));
  // 새로 등록한 행사 이름은 뉴스 검색으로도 따라간다
  assert.ok(store.data.sources.some((x) => x.kind === "news" && x.eventName === "월첫세일"));
  const src = store.data.sources.find((x) => x.id === "gm-list")!;
  assert.match(src.lastResult ?? "", /카드 10개/);
  assert.match(src.lastResult ?? "", /비세일 2/);
  assert.match(src.lastResult ?? "", /등록 2/);
  assert.equal(src.lastError, "");
});

test("기획전 목록: 다시 실행하면 같은 행사를 또 만들지 않는다 (아는 행사가 됨)", async () => {
  const store = storeWith([listingSource()]);
  const fetcher = fetcherOf({ [LIST_URL]: LIST_HTML });
  await runCrawl(store, { fetcher, news: noNews }, { today: TODAY, now: "t" });
  const n = store.data.events.length;
  await runCrawl(store, { fetcher, news: noNews }, { today: TODAY, now: "t2", force: true });
  assert.equal(store.data.events.length, n);
});

test("기획전 목록: 공식 도메인이 아니면 자동 등록하지 않고 승인 대기", async () => {
  const url = "https://shopping-info.example.com/events";
  const store = storeWith([listingSource({ url })]);
  await runCrawl(store, { fetcher: fetcherOf({ [url]: LIST_HTML }), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(store.data.events.filter((e) => e.origin === "auto").length, 0);
  assert.ok(store.data.candidates.some((c) => c.title === "월첫세일"));
});

test("기획전 목록: 가까운 기존 일정(다른 이름)이 있으면 승인 대기", async () => {
  const near: SaleEvent = {
    id: "x",
    brandId: "gmarket",
    title: "연말 감사제",
    start: "2026-12-02",
    end: "2026-12-06",
    status: "confirmed",
    sourceUrl: "https://example.com",
    verifiedAt: "t",
  };
  const store = storeWith([listingSource()], [near]);
  await runCrawl(store, { fetcher: fetcherOf({ [LIST_URL]: LIST_HTML }), news: noNews }, { today: TODAY, now: "t" });
  assert.ok(!store.data.events.some((e) => e.title === "월첫세일"));
  assert.ok(store.data.candidates.some((c) => c.title === "월첫세일" && /기존 '연말 감사제'/.test(c.reason)));
});

test("기획전 목록: 한 번에 자동 등록하는 수는 상한까지, 나머지는 승인 대기", async () => {
  // 서로 겹치지 않는 기간 (가까운 일정끼리는 승인 대기가 되므로 10일씩 띄움)
  const periods = ["2026.12.05 ~ 2026.12.09", "2026.12.15 ~ 2026.12.19", "2026.12.25 ~ 2026.12.29", "2027.01.04 ~ 2027.01.08", "2027.01.14 ~ 2027.01.18", "2027.01.24 ~ 2027.01.28"];
  const names = ["가을", "겨울", "봄맞이", "새해", "설맞이", "주말"];
  const many = periods.map((p, i) => `<li><a href="/n/event/${200 + i}"><span class="title">${names[i]} 슈퍼세일</span><span>${p}</span></a></li>`).join("");
  const html = `<html><body><ul>${many}</ul></body></html>`;
  const store = storeWith([listingSource()]);
  await runCrawl(store, { fetcher: fetcherOf({ [LIST_URL]: html }), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(store.data.events.filter((e) => e.origin === "auto").length, LISTING_MAX_CREATE_PER_SOURCE);
  assert.equal(store.data.candidates.length, 6 - LISTING_MAX_CREATE_PER_SOURCE);
});

test("기획전 목록: 실패 이유를 남긴다 (robots 차단, 403, 봇 확인, 로그인, 카드 0개)", async () => {
  const run = async (pages: Record<string, string | Error>, blocked: string[] = []) => {
    const store = storeWith([listingSource()]);
    const fetcher = fetcherOf(pages, blocked);
    const s = await runCrawl(store, { fetcher, news: noNews }, { today: TODAY, now: "t" });
    return { src: store.data.sources[0], status: s.sources[0].status, opened: fetcher.opened };
  };
  const robots = await run({ [LIST_URL]: LIST_HTML }, ["https://www.gmarket.co.kr/"]);
  assert.equal(robots.status, "robots-blocked");
  assert.deepEqual(robots.opened, []); // robots.txt가 막으면 읽지 않는다
  assert.match(robots.src.lastError ?? "", /robots/);

  const forbidden = await run({ [LIST_URL]: new Error("HTTP 403") });
  assert.equal(forbidden.status, "blocked");
  assert.match(forbidden.src.lastError ?? "", /막힘.*403/);

  const cf = await run({ [LIST_URL]: "<html><head><title>Just a moment...</title></head><body>cf_chl_opt</body></html>" });
  assert.equal(cf.status, "blocked");
  assert.match(cf.src.lastError ?? "", /막힘.*봇 확인/);

  const login = await run({ [LIST_URL]: '<html><body><form><input name="id"><input type="password" name="pw"></form><a href="/join">회원가입</a></body></html>' });
  assert.equal(login.status, "blocked");
  assert.match(login.src.lastError ?? "", /막힘.*로그인/);

  const empty = await run({ [LIST_URL]: "<html><body><p>이벤트 준비 중입니다</p></body></html>" });
  assert.equal(empty.status, "empty");
  assert.match(empty.src.lastError ?? "", /카드 0개/);
});

test("기획전 목록: 실행당 여는 목록 페이지 수 상한", async () => {
  const sources = Array.from({ length: LISTING_MAX_PAGES_PER_RUN + 2 }, (_, i) => listingSource({ id: `l${i}`, url: `${LIST_URL}?page=${i}` }));
  const fetcher = fetcherOf(Object.fromEntries(sources.map((s) => [s.url, LIST_HTML])));
  const s = await runCrawl(storeWith(sources), { fetcher, news: noNews }, { today: TODAY, now: "t" });
  assert.equal(fetcher.opened.length, LISTING_MAX_PAGES_PER_RUN);
  assert.equal(s.sources.filter((x) => x.status === "skipped-budget").length, 2);
});

test("막힌 기획전 목록 7곳: 기본 감시에서 빠지고 기존 항목은 지움 목록에", () => {
  const ids = new Set(BRANDS.map((b) => b.id));
  assert.deepEqual(LISTING_SOURCES_BLOCKED.map((s) => s.brandId).sort(), ["11st", "coupang", "gmarket", "lotteon", "musinsa", "oliveyoung", "ssg"]);
  for (const s of LISTING_SOURCES_BLOCKED) {
    assert.ok(ids.has(s.brandId), s.brandId);
    assert.equal(s.kind, "listing");
    assert.ok(s.official && s.enabled);
    assert.match(s.note ?? "", /첫 실행 확인 필요/);
    assert.ok(!DEFAULT_SOURCES.includes(s));
    assert.ok(OBSOLETE_SOURCE_KEYS.includes(sourceKey(s)));
  }
});
