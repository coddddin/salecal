import assert from "node:assert/strict";
import { test } from "node:test";
import type { Pattern, SaleEvent, Source } from "../../src/data/types";
import { classify } from "../classify";
import { extractEvents } from "../extract";
import { parseRobots, pathAllowed, type Fetcher } from "../fetch";
import { htmlToText } from "../html";
import { assertPublicUrl, isPublicIp } from "../net-guard";
import { parseBingNewsRss, parseGoogleNewsRss, type NewsItem, type NewsSearch } from "../news";
import { nearestWeekday, predictEvents } from "../patterns";
import { AGGREGATOR_DOMAINS, clusterRanges, isAggregator, runCrawl, UNSUPPORTED_RUNS_TO_HIDE } from "../pipeline";
import { addDays, diffDays } from "../../src/lib/dates";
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
    siteRequests: [{ id: "newshop.example", url: "https://newshop.example/", host: "newshop.example", votes: 0, status: "pending", createdAt: "" }],
    reports: { bad: 3 },
    votes: { "newshop.example": 2 },
  });
  const noNews: NewsSearch = { search: async () => [] };

  const s1 = await runCrawl(store, { fetcher, news: noNews }, { today: T, now: "2026-11-20T00:00:00Z" });
  assert.deepEqual(s1.confirmed, ["oy-dec"]);
  assert.equal(store.data.events.find((e) => e.id === "oy-dec")!.status, "confirmed");
  assert.equal(store.data.events.find((e) => e.id === "oy-dec")!.sample, false); // 공식 확인되면 예시 표시 해제
  assert.equal(s1.created.length, 1);
  assert.equal(store.data.events.find((e) => e.origin === "auto")!.title, "Steam Winter Sale");
  assert.equal(s1.candidates, 1);
  assert.equal(store.data.candidates[0].reason, "공식 출처가 아님");
  assert.match(s1.sources.find((x) => x.id === "gone")!.status, /error/);
  assert.deepEqual(s1.hidden, ["bad"]);
  assert.equal(store.data.events.find((e) => e.id === "bad")!.hidden, true);
  assert.deepEqual(s1.siteRequests, [{ id: "newshop.example", status: "ready" }]);
  assert.equal(store.data.siteRequests[0].votes, 2); // 비공개 투표 집계
  assert.equal(store.data.siteRequests[0].test!.pages.find((p) => p.found > 0)!.url, "https://newshop.example/event/list");

  const s2 = await runCrawl(store, { fetcher, news: noNews }, { today: T, now: "2026-11-20T09:00:00Z" });
  assert.ok(s2.sources.filter((x) => x.id !== "gone").every((x) => x.status === "unchanged"));
  assert.equal(s2.created.length + s2.candidates, 0);
});

test("뉴스 제목: '내달 1~7일', '1일부터 7일까지' (기사 날짜 기준)", () => {
  const r = (t: string, ref: string) => extractEvents(t, "2026-11-20", { refDate: ref }).map(({ start, end }) => ({ start, end }));
  assert.deepEqual(r("올리브영, 내달 1~7일 올영세일", "2026-11-25"), [{ start: "2026-12-01", end: "2026-12-07" }]);
  assert.deepEqual(r("올리브영 1일부터 7일까지 올영세일 진행", "2026-11-28"), [{ start: "2026-12-01", end: "2026-12-07" }]);
  assert.deepEqual(r("무신사 무진장 10~21일 개최", "2026-12-03"), [{ start: "2026-12-10", end: "2026-12-21" }]);
  // 기사 날짜가 없으면(공지 페이지) 월 없는 표현은 읽지 않음
  assert.deepEqual(extractEvents("1~7일 세일", "2026-11-20"), []);
  // 월이 있는 형식과 겹쳐 두 번 잡지 않음
  assert.equal(r("12월 1일~7일 올영세일", "2026-11-25").length, 1);
});

test("Google 뉴스 RSS 파싱: 언론사 표기 제거, 도메인으로 통일", () => {
  const xml = `<rss><channel><item><title>올리브영, 내달 1~7일 올영세일 - 머니투데이</title><link>https://news.google.com/a</link>
  <pubDate>Wed, 25 Nov 2026 01:00:00 GMT</pubDate><source url="https://news.mt.co.kr">머니투데이</source></item></channel></rss>`;
  assert.deepEqual(parseGoogleNewsRss(xml), [
    { title: "올리브영, 내달 1~7일 올영세일", description: "", link: "https://news.google.com/a", publisher: "news.mt.co.kr", date: "2026-11-25" },
  ]);
});

const news = (items: Partial<NewsItem>[]): NewsSearch => ({
  search: async () => items.map((i, k) => ({ title: "", description: "", link: `https://n/${k}`, publisher: `p${k}`, date: "2026-11-25", ...i })),
});
const newsSrc: Source = { id: "oy-news", brandId: "oliveyoung", kind: "news", url: "https://www.oliveyoung.co.kr", query: "올영세일", eventName: "올영세일", official: false, enabled: true };
const okFetcher: Fetcher = { get: async () => "", allowed: async () => true };
const emptyStore = (events: SaleEvent[] = []) =>
  new MemoryStore({ sources: [newsSrc], events, candidates: [], siteRequests: [], reports: {} });

test("뉴스: 언론사 2곳이 같은 날짜 → 자동 등록, 오래된 기사·검색어 없는 기사 무시", async () => {
  const store = emptyStore();
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "올리브영, 내달 1~7일 올영세일", publisher: "a.com" },
      { title: "올영세일 1일부터 7일까지", publisher: "b.com" },
      { title: "올영세일 1~7일", publisher: "c.com", date: "2026-09-01" }, // 오래된 기사
      { title: "올리브영 신상품 1~7일 증정", publisher: "d.com" }, // 검색어 없음
    ]),
  }, { today: "2026-11-26", now: "t" });
  assert.equal(s.created.length, 1);
  const e = store.data.events[0];
  assert.deepEqual([e.title, e.start, e.end, e.status, e.origin], ["올영세일", "2026-12-01", "2026-12-07", "confirmed", "auto"]);
});

test("뉴스: 1곳만 보도 → 승인 대기, 날짜가 엇갈리면 → 승인 대기", async () => {
  const one = emptyStore();
  await runCrawl(one, { fetcher: okFetcher, news: news([{ title: "올영세일 내달 1~7일", publisher: "a.com" }]) }, { today: "2026-11-26", now: "t" });
  assert.equal(one.data.events.length, 0);
  assert.equal(one.data.candidates[0].reason, "언론 1곳만 보도");

  const split = emptyStore();
  await runCrawl(split, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 1~7일", publisher: "a.com" },
      { title: "올영세일 내달 1~7일", publisher: "b.com" },
      { title: "올영세일 내달 10~16일", publisher: "c.com" }, // 2일 넘게 다르면 다른 보도로 봄
      { title: "올영세일 내달 10~16일", publisher: "d.com" },
    ]),
  }, { today: "2026-11-26", now: "t" });
  assert.equal(split.data.events.length, 0);
  assert.ok(split.data.candidates.every((c) => c.reason === "다른 날짜 보도와 엇갈림"));
});

test("뉴스: 기존 예상 일정을 보도 날짜로 확정", async () => {
  const store = emptyStore([ev({ id: "pred", origin: "pattern", start: "2026-12-01", end: "2026-12-07" })]);
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 2~8일", publisher: "a.com" },
      { title: "올영세일 2일부터 8일까지", publisher: "b.com" },
    ]),
  }, { today: "2026-11-26", now: "t" });
  assert.deepEqual(s.confirmed, ["pred"]);
  const e = store.data.events[0];
  assert.deepEqual([e.status, e.start, e.end], ["confirmed", "2026-12-02", "2026-12-08"]);
});

test("예상 일정: 반복 패턴 + 작년 일정, 이미 있으면 만들지 않음", () => {
  const p: Pattern = { id: "p", brandId: "oliveyoung", title: "올영세일", months: [3, 6, 9, 12], startDay: 1, days: 7, enabled: true, sourceUrl: "https://x" };
  const out = predictEvents([p], [], "2026-12-02", "t");
  // 12/1은 이미 지남 → 3월만 (120일 이내)
  assert.deepEqual(out.map((e) => [e.start, e.end]), [["2027-03-01", "2027-03-07"]]);

  const existing = [ev({ id: "x", start: "2027-03-02", end: "2027-03-08", status: "confirmed" })];
  assert.equal(predictEvents([p], existing, "2026-12-02", "t").length, 0);

  const lastYear = ev({ id: "ly", brandId: "musinsa", title: "무진장 겨울", start: "2026-01-05", end: "2026-01-11", status: "confirmed" });
  const fromHistory = predictEvents([], [lastYear], "2026-12-02", "t");
  // 2026-01-05는 월요일 → 1년 뒤도 월요일(2027-01-04)로 맞춤
  assert.deepEqual(fromHistory.map((e) => [e.title, e.start, e.end, e.status, e.origin]), [["무진장 겨울", "2027-01-04", "2027-01-10", "expected", "pattern"]]);
  // 예시 데이터는 근거로 쓰지 않음
  assert.equal(predictEvents([], [{ ...lastYear, sample: true }], "2026-12-02", "t").length, 0);
});

test("내부망 주소 차단 (SSRF 방지)", async () => {
  for (const ip of ["127.0.0.1", "10.0.0.5", "172.16.3.1", "192.168.0.1", "169.254.169.254", "::1", "fd00::1", "::ffff:127.0.0.1", "100.64.0.1"]) {
    assert.equal(isPublicIp(ip), false, ip);
  }
  assert.equal(isPublicIp("8.8.8.8"), true);
  await assert.rejects(assertPublicUrl("http://169.254.169.254/latest/meta-data"));
  await assert.rejects(assertPublicUrl("http://evil.example/", async () => ["10.0.0.1"]));
  await assert.rejects(assertPublicUrl("http://ok.example:8080/", async () => ["8.8.8.8"]));
  await assert.rejects(assertPublicUrl("file:///etc/passwd"));
  assert.equal((await assertPublicUrl("https://ok.example/a", async () => ["8.8.8.8"])).pathname, "/a");
});

test("취소·연기 표시: 등록하지 않고, 이미 자동 등록된 같은 기간 일정은 숨김", async () => {
  assert.equal(extractEvents("Next Fest CANCELLED | February 22 - March 1, 2027", "2026-12-01")[0].cancelled, true);
  assert.equal(extractEvents("Next Fest CANCELLED | February 22 - March 1, 2027", "2026-12-01")[0].title, "Next Fest");
  assert.equal(extractEvents("겨울 세일 12.10~12.20 (연기)", "2026-12-01")[0].cancelled, true);

  const store = new MemoryStore({
    sources: [{ id: "steam", brandId: "steam", url: "https://s/", official: true, enabled: true }],
    events: [
      ev({ id: "bad", brandId: "steam", title: "Next Fest CANCELLED", start: "2027-02-22", end: "2027-03-01", status: "confirmed", origin: "auto" }),
      ev({ id: "mine", brandId: "steam", title: "관리자 입력", start: "2027-02-25", end: "2027-02-26", status: "confirmed", origin: "manual" }),
    ],
    candidates: [],
    siteRequests: [],
    reports: {},
  });
  const fetcher: Fetcher = {
    get: async () => "<p>Next Fest CANCELLED | February 22 - March 1, 2027</p><p>Spring Sale | March 18 - March 25, 2027</p>",
    allowed: async () => true,
  };
  const s = await runCrawl(store, { fetcher, news: { search: async () => [] } }, { today: "2026-12-02", now: "t" });
  assert.deepEqual(s.hidden, ["bad"]);
  // 실행이 끝난 뒤 저장된 최종 상태까지 확인 (신고 집계 단계가 되돌리지 않는지)
  assert.equal(store.data.events.find((e) => e.id === "bad")!.hidden, true);
  assert.equal(store.data.events.find((e) => e.id === "bad")!.hiddenReason, "cancelled");
  assert.equal(store.data.events.find((e) => e.id === "mine")!.hidden, undefined); // 관리자 입력은 그대로
  // 다음 실행(페이지 변화 없음)에서도 계속 숨김
  await runCrawl(store, { fetcher, news: { search: async () => [] } }, { today: "2026-12-02", now: "t2" });
  assert.equal(store.data.events.find((e) => e.id === "bad")!.hidden, true);
  assert.equal(s.created.length, 1); // Spring Sale만
  assert.match(store.data.sources[0].lastResult!, /날짜 2개 찾음 → 등록 1 .* 취소 처리 1/);
});

test("뉴스: 제목에 날짜가 없으면 원문 기사 본문에서 검색어 주변 문장으로 찾음", async () => {
  const article = (outlet: string) => `<html><body><nav>메뉴 12.1~12.31 이벤트</nav><div id="articleBody">
    ${outlet} 기자. 무신사가 겨울 정기 세일 무진장을 연다. 무진장은 12월 10일부터 21일까지 진행된다. 지난해 행사는 6월 1~7일이었다.
    한편 다른 브랜드는 12월 1일부터 31일까지 할인한다.</div></body></html>`;
  const pages: Record<string, string> = { "https://a.com/1": article("A"), "https://b.com/2": article("B") };
  const opened: string[] = [];
  const fetcher: Fetcher = {
    get: async (u) => {
      opened.push(u);
      return pages[u];
    },
    allowed: async () => true,
  };
  const src: Source = { ...newsSrc, id: "msn", brandId: "musinsa", query: "무진장", eventName: "무진장" };
  const store = new MemoryStore({ sources: [src], events: [], candidates: [], siteRequests: [], reports: {} });
  await runCrawl(store, {
    fetcher,
    news: news([
      { title: "무신사, 겨울 무진장 개최", link: "https://a.com/1", publisher: "a.com", date: "2026-12-03" },
      { title: "무진장 블랙프라이데이 시작", link: "https://b.com/2", publisher: "b.com", date: "2026-12-03" },
      { title: "무진장 화제", link: "https://news.google.com/rss/articles/x", publisher: "c.com", date: "2026-12-03" }, // 열 수 없는 링크
    ]),
  }, { today: "2026-12-03", now: "t" });
  // Google 뉴스 링크도 이제 브라우저로 열어 본다 (여기선 가짜 페이지가 없어 무시됨)
  assert.deepEqual(opened.sort(), ["https://a.com/1", "https://b.com/2", "https://news.google.com/rss/articles/x"]);
  const e = store.data.events[0];
  assert.deepEqual([e?.title, e?.start, e?.end], ["무진장", "2026-12-10", "2026-12-21"]); // 다른 브랜드 12/1~31, 메뉴 날짜는 무시
  assert.match(store.data.sources[0].lastResult!, /본문 3건 열람, 그중 Google 링크 1건 브라우저/);
});

test("뉴스 결과 요약: 이미 끝난 기간은 따로 표시", async () => {
  const store = emptyStore();
  await runCrawl(store, { fetcher: okFetcher, news: news([{ title: "올영세일 11월 1일~7일", publisher: "a.com", date: "2026-11-20" }]) }, { today: "2026-11-26", now: "t" });
  assert.match(store.data.sources[0].lastResult!, /기간 0개 · 이미 끝난 기간 1개 제외/);
});

test("기사: 과거 행사 문장과 너무 먼 미래 날짜는 무시", () => {
  const r = (t: string) => extractEvents(t, "2026-12-03", { refDate: "2026-12-03" }).map((x) => [x.start, x.end]);
  assert.deepEqual(r("지난해 행사는 6월 1~7일이었다"), []);
  assert.deepEqual(r("작년 무진장은 12월 9일부터 20일까지 열렸다"), []);
  assert.deepEqual(r("지난 6월 1일부터 7일까지 진행된 여름 무진장"), []);
  assert.deepEqual(r("내년 7월 1일부터 7일까지 여름 세일 예정"), []); // 120일 초과
  assert.deepEqual(r("무진장은 12월 10일부터 21일까지 진행된다"), [["2026-12-10", "2026-12-21"]]);
  // 공지 페이지(기사 날짜 없음)에는 적용하지 않음
  assert.equal(extractEvents("Summer Sale | June 24 - July 8, 2027", "2026-12-03").length, 1);
});

test("보도자료: 날짜 사이의 시각 표현은 무시", () => {
  const r = (t: string, ref?: string) => extractEvents(t, "2026-06-01", ref ? { refDate: ref } : {}).map((x) => [x.start, x.end]);
  assert.deepEqual(r("무진장 여름 블랙프라이데이를 6월 14일 오후 7시부터 6월 24일 밤 11시 59분까지 진행한다"), [["2026-06-14", "2026-06-24"]]);
  assert.deepEqual(r("무진장은 15일 오후 7시부터 25일 자정까지 열린다", "2026-06-12"), [["2026-06-15", "2026-06-25"]]);
  assert.deepEqual(r("겨울 이구위크 11월 9일(월) 19:00 ~ 11월 19일(목) 23:59"), [["2026-11-09", "2026-11-19"]]);
});

test("요일 기준 패턴: 기준일에 가장 가까운 그 요일", () => {
  assert.equal(nearestWeekday("2027-06-14", 0), "2027-06-13"); // 2027-06-14 월 → 가까운 일요일 6/13
  assert.equal(nearestWeekday("2027-11-20", 0), "2027-11-21"); // 토 → 다음날 일요일
  assert.equal(nearestWeekday("2027-11-21", 0), "2027-11-21");
  const p: Pattern = { id: "m", brandId: "musinsa", title: "무진장 여름", months: [6], startDay: 14, weekday: 0, days: 11, enabled: true, sourceUrl: "https://x" };
  const out = predictEvents([p], [], "2027-03-01", "t");
  assert.deepEqual(out.map((e) => [e.start, e.end]), [["2027-06-13", "2027-06-23"]]);
});

test("근사 합의: 하루이틀 다른 보도는 한 행사로 묶고, 가장 많이 나온 날짜를 대표로", () => {
  const g = (start: string, end: string, pubs: string[]) => ({ start, end, publishers: new Set(pubs), first: null });
  const out = clusterRanges([g("2026-11-29", "2026-12-07", ["a"]), g("2026-11-30", "2026-12-06", ["b", "c"]), g("2027-03-01", "2027-03-07", ["d"])]);
  assert.deepEqual(out.map((x) => [x.start, x.end, [...x.publishers].sort().join("")]), [
    ["2026-11-30", "2026-12-06", "abc"],
    ["2027-03-01", "2027-03-07", "d"],
  ]);
});

test("뉴스: 날짜가 하루 다른 두 언론사 → 묶어서 자동 등록", async () => {
  const store = emptyStore();
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 1~7일", publisher: "a.com" },
      { title: "올영세일 11월 30일부터 12월 6일까지", publisher: "b.com" },
    ]),
  }, { today: "2026-11-26", now: "t" });
  assert.equal(s.created.length, 1);
});

test("Bing 뉴스 RSS: 원문 링크 복원, 요약문, 언론사 도메인", () => {
  const xml = `<rss xmlns:News="https://www.bing.com/news/search?q=x&amp;format=rss"><channel><item>
    <title>무신사, 무진장 개최</title>
    <link>http://www.bing.com/news/apiclick.aspx?ref=FexRss&amp;aid=&amp;url=https%3a%2f%2fwww.hankyung.com%2farticle%2f202606120001&amp;c=1</link>
    <description>무신사는 14일 오후 7시부터 24일까지 무진장을 연다고 밝혔다.</description>
    <pubDate>Fri, 12 Jun 2026 01:00:00 GMT</pubDate><News:Source>한국경제</News:Source></item></channel></rss>`;
  assert.deepEqual(parseBingNewsRss(xml), [
    {
      title: "무신사, 무진장 개최",
      description: "무신사는 14일 오후 7시부터 24일까지 무진장을 연다고 밝혔다.",
      link: "https://www.hankyung.com/article/202606120001",
      publisher: "hankyung.com",
      date: "2026-06-12",
    },
  ]);
  // 요약문만으로도 기간을 읽을 수 있음 (시각 표현 무시, 기사 날짜 기준)
  const [x] = extractEvents(parseBingNewsRss(xml)[0].description, "2026-06-12", { refDate: "2026-06-12" });
  assert.deepEqual([x.start, x.end], ["2026-06-14", "2026-06-24"]);
});

test("뉴스룸 따라가기: 목록에서 검색어 글만 열고, 발행일 기준으로 '15일부터 25일까지' 해석", async () => {
  const list = `<ul>
    <li><a href="/newsroom/2027-0611">무신사, 15일부터 '무진장 여름 블랙프라이데이' 개최</a></li>
    <li><a href="/newsroom/2027-0601">무신사 스탠다드 신상품 출시</a></li>
    <li><a href="https://other.example/x">무진장 외부 링크</a></li></ul>`;
  const article = `<html><head><meta property="article:published_time" content="2027-06-11T09:00:00+09:00"></head><body>
    <div id="articleBody">무신사가 여름 정기 할인 행사 무진장을 15일 오후 7시부터 25일 밤 11시 59분까지 진행한다. 지난해 무진장은 6월 1~11일 열렸다.</div></body></html>`;
  const opened: string[] = [];
  const fetcher: Fetcher = {
    get: async (u) => {
      opened.push(u);
      return u === "https://newsroom.example/list" ? list : article;
    },
    allowed: async () => true,
  };
  const src: Source = { id: "nr", brandId: "musinsa", url: "https://newsroom.example/list", official: true, enabled: true, follow: true, query: "무진장", eventName: "무진장" };
  const store = new MemoryStore({ sources: [src], events: [], candidates: [], siteRequests: [], reports: {} });
  const s = await runCrawl(store, { fetcher, news: { search: async () => [] } }, { today: "2027-06-12", now: "t" });
  assert.deepEqual(opened, ["https://newsroom.example/list", "https://newsroom.example/newsroom/2027-0611"]); // 다른 글·외부 링크는 안 엶
  assert.equal(s.created.length, 1);
  const e = store.data.events[0];
  assert.deepEqual([e.title, e.start, e.end, e.status], ["무진장", "2027-06-15", "2027-06-25", "confirmed"]);
});

test("RSS 피드(커뮤니티): 피드 하나는 출처 1곳, 뉴스와 합쳐 2곳이면 자동 등록", async () => {
  const feed = `<rss><channel>
    <item><title>올영세일 내달 1~7일 확정!</title><link>https://community.example/1</link><pubDate>Wed, 25 Nov 2026 03:00:00 GMT</pubDate></item>
    <item><title>올영세일 1~7일 맞나요</title><link>https://community.example/2</link><pubDate>Wed, 25 Nov 2026 04:00:00 GMT</pubDate></item>
    <item><title>오늘 저녁 메뉴</title><link>https://community.example/3</link><pubDate>Wed, 25 Nov 2026 05:00:00 GMT</pubDate></item>
  </channel></rss>`;
  const rssSrc: Source = { id: "rss", brandId: "oliveyoung", kind: "rss", url: "https://community.example/rss", query: "올영세일", eventName: "올영세일", official: false, enabled: true };
  const fetcher: Fetcher = { get: async () => feed, allowed: async () => true };

  // 피드만으로는 1곳 → 승인 대기
  const only = new MemoryStore({ sources: [rssSrc], events: [], candidates: [], siteRequests: [], reports: {} });
  await runCrawl(only, { fetcher, news: { search: async () => [] } }, { today: "2026-11-26", now: "t" });
  assert.equal(only.data.events.length, 0);
  assert.equal(only.data.candidates[0].reason, "언론 1곳만 보도");
  assert.match(only.data.sources[0].lastResult!, /기사 3건 → 최근·검색어 일치 2건/);

  // 같은 브랜드의 뉴스 검색과 합치면 서로 다른 출처 2곳 → 자동 등록
  const both = new MemoryStore({ sources: [rssSrc, newsSrc], events: [], candidates: [], siteRequests: [], reports: {} });
  const s = await runCrawl(both, { fetcher, news: news([{ title: "올리브영, 내달 1~7일 올영세일", publisher: "news.example" }]) }, { today: "2026-11-26", now: "t" });
  assert.equal(s.created.length, 1);
  assert.deepEqual([both.data.events[0].start, both.data.events[0].end], ["2026-12-01", "2026-12-07"]);
  assert.match(both.data.sources[1].lastResult!, /'올영세일' 합산 12\/01~12\/07 2곳 → 등록 1/);
});

test("백테스트: 기본 패턴이 2024~2026년 실제 일정을 ±7일 안으로 맞히는지", async () => {
  const { DEFAULT_PATTERNS } = await import("../../src/data/sources");
  // 조사로 확인된 실제 시작일 (출처는 src/data/sources.ts 주석)
  const actual: [string, string][] = [
    ["올영세일", "2025-03-01"], ["올영세일", "2025-05-31"], ["올영세일", "2025-08-29"], ["올영세일", "2025-11-30"],
    ["무진장 여름", "2024-06-23"], ["무진장 여름", "2025-06-15"], ["무진장 여름", "2026-06-14"],
    ["무진장 겨울", "2024-11-24"], ["무진장 겨울", "2025-11-16"], ["무진장 겨울", "2026-11-22"],
    ["이구위크 여름", "2025-06-04"], ["이구위크 여름", "2026-06-01"],
    ["이구위크 겨울", "2025-11-03"], ["이구위크 겨울", "2026-11-09"],
    ["그랜드십일절", "2025-11-01"], ["그랜드십일절", "2026-11-01"], ["그랜드십일절 (5월)", "2026-05-06"],
    ["빅스마일데이 (5월)", "2026-05-06"], ["빅스마일데이", "2026-11-02"],
    ["쿠가세", "2026-04-27"], ["쿠패세", "2026-06-15"],
    ["집요한세일 블랙프라이데이", "2025-11-17"], ["집요한세일 블랙프라이데이", "2026-11-16"],
    ["쓱데이", "2024-11-01"], ["쓱데이", "2025-10-30"], ["쓱데이", "2026-10-30"],
    ["겨울 정기세일", "2024-11-15"], ["겨울 정기세일", "2025-11-14"], ["겨울 정기세일", "2026-11-13"],
    ["겨울 정기세일 (더 세일)", "2024-11-15"], ["겨울 정기세일 (더 세일)", "2025-11-14"], ["겨울 정기세일 (더 세일)", "2026-11-13"],
    ["여름 정기세일", "2024-06-21"], ["여름 정기세일", "2025-06-27"], ["여름 정기세일", "2026-06-26"],
    ["에이블리 블랙프라이데이", "2024-11-18"], ["에이블리 블랙프라이데이", "2025-11-17"], ["에이블리 블랙프라이데이", "2026-11-16"],
    ["프라임 빅 딜 데이", "2023-10-10"], ["프라임 빅 딜 데이", "2024-10-08"], ["프라임 빅 딜 데이", "2025-10-07"], ["프라임 빅 딜 데이", "2026-10-06"],
    ["에픽게임즈 메가 세일", "2024-05-16"], ["에픽게임즈 메가 세일", "2025-05-15"], ["에픽게임즈 메가 세일", "2026-05-14"],
    ["에픽게임즈 홀리데이 세일", "2024-12-12"], ["에픽게임즈 홀리데이 세일", "2025-12-11"],
    ["데이즈 오브 플레이", "2024-05-29"], ["데이즈 오브 플레이", "2025-05-28"], ["데이즈 오브 플레이", "2026-05-27"],
  ];
  const errors: string[] = [];
  const offs: number[] = [];
  for (const [title, start] of actual) {
    const pat = DEFAULT_PATTERNS.find((p) => p.title === title)!;
    const today = addDays(start, -60);
    const pred = predictEvents([{ ...pat, id: "x" }], [], today, "t").find((e) => Math.abs(diffDays(e.start, start)) <= 40);
    const off = pred ? diffDays(start, pred.start) : 999;
    offs.push(Math.abs(off));
    if (Math.abs(off) > 7) errors.push(`${title} ${start}: 예측 ${pred?.start ?? "없음"} (${off}일)`);
  }
  console.log(`백테스트 ${actual.length}건, 평균 오차 ${(offs.reduce((a, b) => a + b, 0) / offs.length).toFixed(1)}일, 최대 ${Math.max(...offs)}일`);
  assert.deepEqual(errors, []);
});

test("기본값 동기화: 없는 것만 추가, 옛 항목 1회 삭제, 관리자가 지운 건 다시 안 만듦", async () => {
  const { syncDefaults, sourceKey } = await import("../defaults");
  const { DEFAULT_SOURCES, DEFAULT_PATTERNS } = await import("../../src/data/sources");
  const store = new MemoryStore({
    sources: [
      { id: "old", brandId: "11st", kind: "news", url: "https://www.11st.co.kr", query: "십일절", official: false, enabled: true },
      { id: "steam", ...DEFAULT_SOURCES[0] },
    ],
    events: [], candidates: [], siteRequests: [], reports: {},
  });
  const r1 = await syncDefaults(store);
  assert.deepEqual(r1.removed, ["source:news|11st|십일절"]);
  assert.equal(store.data.sources.length, DEFAULT_SOURCES.length); // Steam은 이미 있어 중복 없음
  assert.equal(store.data.patterns!.length, DEFAULT_PATTERNS.length);

  // 관리자가 하나 지운 뒤 다시 동기화해도 되살아나지 않음
  const victim = store.data.sources.find((s) => s.kind === "news")!;
  await store.deleteSource(victim.id);
  const r2 = await syncDefaults(store);
  assert.deepEqual(r2, { added: [], removed: [] });
  assert.ok(!store.data.sources.some((s) => sourceKey(s) === sourceKey(victim)));
});

test("기사: 'N일간'은 기간 길이, 결과 기사·과거형 문장은 무시", () => {
  const r = (t: string, ref = "2026-11-27") => extractEvents(t, "2026-11-27", { refDate: ref }).map((x) => [x.start, x.end]);
  assert.deepEqual(r("닥터지, 29일부터 7일간 12월 올영세일 참가"), [["2026-11-29", "2026-12-05"]]);
  assert.deepEqual(r("12월 1일부터 7일간 올영세일"), [["2026-12-01", "2026-12-07"]]);
  assert.deepEqual(r("올영세일을 내달 1일부터 7일까지 진행한다"), [["2026-12-01", "2026-12-07"]]); // '진행한다'는 미래
  assert.deepEqual(r("이구위크는 9일부터 19일까지 진행됐다", "2026-12-01"), []);
  assert.deepEqual(r("9일부터 19일까지 진행된 이구위크에서 거래액 1749억", "2026-12-01"), []);
  assert.deepEqual(r("29CM, 이구위크 9~19일 거래액 역대 최대", "2026-12-01"), []);
});

test("중계 사이트(msn 등)는 독립 언론사로 세지 않음", async () => {
  assert.ok(isAggregator("msn.com") && isAggregator("www.msn.com") && isAggregator("kr.msn.com"));
  assert.ok(isAggregator("n.news.naver.com") && isAggregator("v.daum.net") && isAggregator("news.google.com"));
  assert.ok(!isAggregator("edaily.co.kr") && !isAggregator("notmsn.com"));
  assert.ok(AGGREGATOR_DOMAINS.includes("msn.com"));

  const store = emptyStore();
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 내달 1~7일", publisher: "edaily.co.kr" },
      { title: "올영세일 내달 1~7일", publisher: "msn.com" }, // 이데일리 기사를 옮겨 실음
      { title: "올영세일 내달 1~7일", publisher: "v.daum.net" },
    ]),
  }, { today: "2026-11-26", now: "t" });
  assert.equal(s.created.length, 0);
  assert.equal(store.data.candidates[0].reason, "언론 1곳만 보도");
  assert.match(store.data.sources[0].lastResult!, /기사 3건 \(중계 사이트 2건 제외\) → 최근·검색어 일치 1건/);
});

const queryNews = (byQuery: Record<string, Partial<NewsItem>[]>): NewsSearch => ({
  search: async (q) => (byQuery[q] ?? []).map((i, k) => ({ title: "", description: "", link: `https://n/${q}/${k}`, publisher: `p${k}`, date: "2026-11-25", ...i })),
});
const T2 = { today: "2026-12-02", now: "2026-12-02T00:00:00Z" };

test("뉴스: 같은 브랜드의 다른 행사는 따로 합산 (컬리푸드페스타 ≠ 컬리뷰티페스타)", async () => {
  const k = (id: string, q: string): Source => ({ id, brandId: "kurly", kind: "news", url: "https://www.kurly.com", query: q, eventName: q, official: false, enabled: true });
  const store = new MemoryStore({ sources: [k("food", "컬리푸드페스타"), k("beauty", "컬리뷰티페스타")], events: [], candidates: [], siteRequests: [], reports: {} });
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: queryNews({
      컬리푸드페스타: [
        { title: "컬리푸드페스타 12월 10일~15일 개최", publisher: "a.com", date: "2026-11-27" },
        { title: "컬리푸드페스타 12월 10일~15일 개최", publisher: "b.com", date: "2026-11-28" },
      ],
      컬리뷰티페스타: [
        { title: "컬리뷰티페스타 12월 20일부터 26일까지", publisher: "c.com" },
        { title: "컬리뷰티페스타 12월 20일부터 26일까지", publisher: "d.com" },
      ],
    }),
  }, T2);
  assert.equal(s.created.length, 2);
  assert.equal(s.candidates, 0);
  const byTitle = Object.fromEntries(store.data.events.map((e) => [e.title, e]));
  assert.deepEqual([byTitle["컬리푸드페스타"].start, byTitle["컬리푸드페스타"].end], ["2026-12-10", "2026-12-15"]);
  assert.deepEqual([byTitle["컬리뷰티페스타"].start, byTitle["컬리뷰티페스타"].end], ["2026-12-20", "2026-12-26"]);
  assert.deepEqual([byTitle["컬리푸드페스타"].basis, byTitle["컬리푸드페스타"].evidenceDate], ["news", "2026-11-28"]); // 가장 최근 기사 날짜
  assert.match(store.data.sources[0].lastResult!, /'컬리푸드페스타' 합산 12\/10~12\/15 2곳 → 등록 1/);
  assert.match(store.data.sources[1].lastResult!, /'컬리뷰티페스타' 합산 12\/20~12\/26 2곳 → 등록 1/);
});

/** 예전 방식으로 뉴스 합의로 자동 등록된 일정 (basis 없음, 요약이 "[언론사] 제목") */
const legacyNews = (p: Partial<SaleEvent>) =>
  ev({ status: "confirmed", origin: "auto", summary: "[a.com, b.com] 기사 제목", verifiedAt: "2026-11-30T03:00:00Z", ...p });
const iguSrc: Source = { id: "igu", brandId: "29cm", kind: "news", url: "https://www.29cm.co.kr", query: "이구위크", eventName: "이구위크", official: false, enabled: true };
const iguNews = news([
  { title: "29CM, 11월 9일부터 19일까지 이구위크 진행", publisher: "a.com", date: "2026-11-08" },
  { title: "29CM, 11월 9일부터 19일까지 이구위크 진행", publisher: "b.com", date: "2026-11-08" },
]);

test("자기 교정: 최근 기사가 더는 뒷받침하지 않는 뉴스 일정은 '근거 없음'으로 숨기고, 신고 집계가 되살리지 않음", async () => {
  const wrong = legacyNews({ id: "wrong", brandId: "29cm", title: "이구위크", start: "2026-12-09", end: "2026-12-19" });
  const store = new MemoryStore({ sources: [iguSrc], events: [wrong], candidates: [], siteRequests: [], reports: {} });
  const e = store.data.events[0];
  // 검색 결과가 들쭉날쭉하므로 1·2번째 실행에서는 숨기지 않고 횟수만 센다
  const s1 = await runCrawl(store, { fetcher: okFetcher, news: iguNews }, T2);
  assert.deepEqual([s1.hidden, e.hidden, e.missedRuns], [[], undefined, 1]);
  await runCrawl(store, { fetcher: okFetcher, news: iguNews }, { ...T2, now: "2026-12-02T03:00:00Z" });
  assert.equal(e.missedRuns, 2);
  const s3 = await runCrawl(store, { fetcher: okFetcher, news: iguNews }, { ...T2, now: "2026-12-02T06:00:00Z" });
  assert.deepEqual(s3.hidden, ["wrong"]);
  assert.deepEqual([e.hidden, e.hiddenReason], [true, "unsupported"]); // 신고 0건이어도 집계 단계가 되돌리지 않음
  assert.match(store.data.sources[0].lastResult!, /근거 사라져 숨김 1/);
  // 다음 실행에서도 그대로
  await runCrawl(store, { fetcher: okFetcher, news: iguNews }, { ...T2, now: "2026-12-02T09:00:00Z" });
  assert.deepEqual([e.hidden, e.hiddenReason], [true, "unsupported"]);
});

test("자기 교정: 한 번 근거가 안 보여도(검색 흔들림) 바로 숨기지 않고, 근거가 다시 보이면 횟수 초기화", async () => {
  const ok = legacyNews({ id: "ok", start: "2026-12-17", end: "2026-12-20", title: "올영세일" });
  const store = emptyStore([ok]);
  const dip = news([{ title: "올영세일 신상품 소식", publisher: "a.com", date: "2026-12-01" }]); // 날짜 없는 기사만 잡힌 실행
  const back = news([{ title: "올영세일 17일부터 20일까지", publisher: "a.com", date: "2026-12-01" }]); // 1곳이라도 근거 보임
  await runCrawl(store, { fetcher: okFetcher, news: dip }, T2);
  assert.deepEqual([ok.hidden, ok.missedRuns], [undefined, 1]);
  await runCrawl(store, { fetcher: okFetcher, news: back }, T2);
  assert.deepEqual([ok.hidden, ok.missedRuns], [undefined, 0]);
});

test("자기 교정: 예전 규칙으로 바로 숨겨진 일정은 일단 다시 보이고, 다음에도 근거가 없으면 다시 숨김", async () => {
  const legacyHidden = legacyNews({ id: "k", brandId: "29cm", title: "이구위크", start: "2026-12-09", end: "2026-12-19", hidden: true, hiddenReason: "unsupported" });
  const store = new MemoryStore({ sources: [iguSrc], events: [legacyHidden], candidates: [], siteRequests: [], reports: {} });
  await runCrawl(store, { fetcher: okFetcher, news: iguNews }, T2);
  assert.deepEqual([legacyHidden.hidden, legacyHidden.missedRuns], [false, UNSUPPORTED_RUNS_TO_HIDE - 1]);
  await runCrawl(store, { fetcher: okFetcher, news: iguNews }, { ...T2, now: "2026-12-02T03:00:00Z" });
  assert.deepEqual([legacyHidden.hidden, legacyHidden.hiddenReason], [true, "unsupported"]);
});

test("자기 교정: 근거가 오래됐거나, 이미 시작했거나, 공식 페이지 근거면 숨기지 않음", async () => {
  const store = new MemoryStore({
    sources: [iguSrc],
    events: [
      legacyNews({ id: "old", brandId: "29cm", title: "이구위크", start: "2026-12-09", end: "2026-12-19", verifiedAt: "2026-10-30T00:00:00Z" }),
      legacyNews({ id: "aged", brandId: "29cm", title: "이구위크", start: "2026-12-20", end: "2026-12-25", basis: "news", evidenceDate: "2026-11-01" }),
      legacyNews({ id: "started", brandId: "29cm", title: "이구위크", start: "2026-12-01", end: "2026-12-08" }),
      legacyNews({ id: "page", brandId: "29cm", title: "이구위크", start: "2026-12-27", end: "2026-12-30", summary: "이구위크 12.27~12.30" }),
    ],
    candidates: [],
    siteRequests: [],
    reports: {},
  });
  const s = await runCrawl(store, { fetcher: okFetcher, news: iguNews }, T2);
  assert.deepEqual(s.hidden, []);
  assert.ok(store.data.events.every((e) => !e.hidden));
});

test("자기 교정: 가까운 믿을 만한 보도가 있으면 날짜를 고치고 후보를 만들지 않음 (11/29~12/7 → 11/29~12/5)", async () => {
  const oy = legacyNews({ id: "oy", start: "2026-11-29", end: "2026-12-07" });
  const store = emptyStore([oy]);
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "닥터지, 29일부터 7일간 12월 올영세일 참가", publisher: "a.com", date: "2026-11-27" },
      { title: "닥터지, 29일부터 7일간 12월 올영세일 참가", publisher: "b.com", date: "2026-11-27" },
    ]),
  }, T2);
  assert.deepEqual(s.corrected, ["oy"]);
  assert.equal(s.created.length + s.candidates, 0);
  assert.equal(store.data.candidates.length, 0);
  const e = store.data.events[0];
  assert.deepEqual([e.start, e.end, e.status, e.hidden, e.basis, e.evidenceDate], ["2026-11-29", "2026-12-05", "confirmed", undefined, "news", "2026-11-27"]);
  assert.equal(e.sourceUrl, "https://n/0");
  assert.match(store.data.sources[0].lastResult!, /11\/29~12\/05 2곳 → 등록 0 · 확정 0 · 대기 0 · 유지 1 · 날짜 정정 1/);
});

test("자기 교정: 근거 없음으로 숨긴 일정은 믿을 만한 보도가 돌아오면 다시 보임 (날짜도 맞춤)", async () => {
  const back = legacyNews({ id: "back", start: "2026-12-11", end: "2026-12-16", hidden: true, hiddenReason: "unsupported" });
  const reported = legacyNews({ id: "rep", start: "2026-12-11", end: "2026-12-16", hidden: true, hiddenReason: "reports", reportCount: 3 });
  const store = new MemoryStore({ sources: [newsSrc], events: [back, reported], candidates: [], siteRequests: [], reports: { rep: 3 } });
  const s = await runCrawl(store, {
    fetcher: okFetcher,
    news: news([
      { title: "올영세일 12월 10일~16일", publisher: "a.com" },
      { title: "올영세일 12월 10일~16일", publisher: "b.com" },
    ]),
  }, T2);
  assert.deepEqual(s.corrected, ["back"]);
  assert.equal(s.candidates + s.created.length, 0);
  assert.deepEqual([back.hidden, back.start, back.end], [false, "2026-12-10", "2026-12-16"]);
  assert.equal(reported.hidden, true); // 신고로 숨긴 건 그대로
  assert.match(store.data.sources[0].lastResult!, /다시 보임 1/);
});

test("뉴스룸 따라가기 진단: 목록 링크 수·검색어 글 수·열람 수·날짜 수", async () => {
  const run = async (list: string) => {
    const fetcher: Fetcher = {
      get: async (u) =>
        u === "https://newsroom.example/list"
          ? list
          : `<html><head><meta property="article:published_time" content="2027-06-11T09:00:00+09:00"></head><body><div id="articleBody">무진장을 15일부터 25일까지 진행한다.</div></body></html>`,
      allowed: async () => true,
    };
    const src: Source = { id: "nr", brandId: "musinsa", url: "https://newsroom.example/list", official: true, enabled: true, follow: true, query: "무진장", eventName: "무진장" };
    const store = new MemoryStore({ sources: [src], events: [], candidates: [], siteRequests: [], reports: {} });
    await runCrawl(store, { fetcher, news: { search: async () => [] } }, { today: "2027-06-12", now: "t" });
    return store.data.sources[0].lastResult!;
  };
  assert.equal(
    await run(`<a href="/n/1">무진장 여름 개최</a><a href="/n/2">신상품</a><a href="/n/3">채용</a>`),
    "목록 링크 3개 중 '무진장' 글 1개 → 열람 1개 → 날짜 1개 → 등록 1 · 확정 0 · 대기 0",
  );
  assert.equal(await run(`<a href="/n/2">신상품</a><a href="/n/3">채용</a>`), "목록 링크 2개 중 '무진장' 글 0개 → 열람 0개 → 날짜 0개 → 등록 0 · 확정 0 · 대기 0");
});

test("Google 뉴스 링크는 브라우저로 열어 원문 본문을 읽는다 (Bing이 비어도)", async () => {
  const { articleOpenMode } = await import("../pipeline");
  assert.equal(articleOpenMode("https://news.google.com/rss/articles/CBMiX"), "render");
  assert.equal(articleOpenMode("https://www.hankyung.com/a/1"), "plain");
  assert.equal(articleOpenMode("https://n.news.naver.com/a/1"), null);

  const opened: { url: string; render?: boolean }[] = [];
  const fetcher: Fetcher = {
    get: async (url, o) => {
      opened.push({ url, render: o?.render });
      return `<div id="articleBody">컬리가 컬리푸드페스타를 12월 17일부터 20일까지 연다.</div>`;
    },
    allowed: async () => true,
  };
  const src: Source = { ...newsSrc, id: "food", brandId: "kurly", query: "컬리푸드페스타", eventName: "컬리푸드페스타" };
  const store = new MemoryStore({ sources: [src], events: [], candidates: [], siteRequests: [], reports: {} });
  const s = await runCrawl(store, {
    fetcher,
    news: news([
      { title: "컬리푸드페스타 개최", link: "https://news.google.com/rss/articles/A", publisher: "a.com", date: "2026-11-26" },
      { title: "컬리푸드페스타 184개 브랜드", link: "https://news.google.com/rss/articles/B", publisher: "b.com", date: "2026-11-26" },
    ]),
  }, { today: "2026-12-02", now: "t" });
  assert.deepEqual(opened.map((o) => o.render), [true, true]);
  assert.equal(s.created.length, 1);
  assert.match(store.data.sources[0].lastResult!, /그중 Google 링크 2건 브라우저/);
});

test("신고 숨김: 관리자가 확인해 다시 보이게 한 신고는 다시 세지 않고, 새 신고가 기준만큼 쌓이면 다시 숨김", async () => {
  const kept = legacyNews({ id: "kept", start: "2026-12-11", end: "2026-12-16", hidden: false, hiddenReason: "reports", reportCount: 3, reportsReviewed: 3 });
  const store = new MemoryStore({ sources: [], events: [kept], candidates: [], siteRequests: [], reports: { kept: 4 } });
  const s1 = await runCrawl(store, { fetcher: okFetcher, news: news([]) }, T2);
  assert.deepEqual(s1.hidden, []);
  assert.equal(kept.hidden, false);
  assert.equal(kept.reportCount, 4);

  store.data.reports = { kept: 6 };
  const s2 = await runCrawl(store, { fetcher: okFetcher, news: news([]) }, T2);
  assert.deepEqual(s2.hidden, ["kept"]);
  assert.equal(kept.hidden, true);
});
