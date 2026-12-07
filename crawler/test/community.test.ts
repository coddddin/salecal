import assert from "node:assert/strict";
import { test } from "node:test";
import { COMMUNITY_BRAND_ID, COMMUNITY_SOURCES, DEFAULT_SOURCES } from "../../src/data/sources";
import type { SaleEvent, Source } from "../../src/data/types";
import { isChallengePage, isCommunity, isOfficialEventLink, parseCommunityBoard, rowDate, unwrapLink } from "../community";
import { sourceKey, syncDefaults } from "../defaults";
import { decodeBody, type Fetcher } from "../fetch";
import type { NewsSearch } from "../news";
import { runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const TODAY = "2026-11-28";

// 뽐뿌 RSS 모양 (요약에 본문·작성자가 있어도 링크만 꺼낸다)
const PPOMPPU_RSS = `<?xml version="1.0" encoding="utf-8"?>
<rss version="2.0"><channel><title>뽐뿌게시판</title>
<item><title><![CDATA[[G마켓] 끝장세일 12/1~12/7 최대 70%]]></title>
  <link>https://www.ppomppu.co.kr/zboard/view.php?id=ppomppu&amp;no=100</link>
  <pubDate>Thu, 26 Nov 2026 10:00:00 +0900</pubDate>
  <author>닉네임123</author>
  <description><![CDATA[본문 내용입니다 <a href="https://s.ppomppu.co.kr/?target=https%3A%2F%2Fwww.gmarket.co.kr%2Fn%2Fevent%2F777">링크</a> https://www.coupang.com/vp/products/1]]></description></item>
<item><title><![CDATA[[쿠팡] 삼다수 2L 12개 (9,900원/무료)]]></title>
  <link>https://www.ppomppu.co.kr/zboard/view.php?id=ppomppu&amp;no=101</link>
  <pubDate>Thu, 26 Nov 2026 11:00:00 +0900</pubDate><description>상품</description></item>
<item><title><![CDATA[[G마켓] 지난달 끝장세일 후기 (거래액 기록했네요)]]></title>
  <link>https://www.ppomppu.co.kr/zboard/view.php?id=ppomppu&amp;no=102</link>
  <pubDate>Thu, 26 Nov 2026 12:00:00 +0900</pubDate><description>x</description></item>
<item><title><![CDATA[[G마켓] 끝장세일 9/1~9/7]]></title>
  <link>https://www.ppomppu.co.kr/zboard/view.php?id=ppomppu&amp;no=50</link>
  <pubDate>Mon, 01 Sep 2026 10:00:00 +0900</pubDate><description>x</description></item>
</channel></rss>`;

// 클리앙 목록 HTML 모양 (RSS 아님 → postPattern으로 글 링크를 찾는다)
const CLIEN_LIST = `<html><body><div class="list_content">
  <div class="list_item"><a class="list_subject" href="/service/board/jirum/9001?od=T31"><span>[G마켓] 끝장세일 12/1~12/7 정리</span></a><span class="timestamp">2026-11-27 13:00:00</span></div>
  <div class="list_item"><a class="list_subject" href="/service/board/jirum/9002"><span>오늘 저녁 뭐 먹지</span></a><span class="timestamp">11-27</span></div>
  <a href="/service/board/notice">공지</a>
</div></body></html>`;

test("커뮤니티 RSS 파싱: 제목·주소·날짜와 요약 속 바깥 링크만 (본문·작성자 없음)", () => {
  const posts = parseCommunityBoard(PPOMPPU_RSS, "https://www.ppomppu.co.kr/rss.php?id=ppomppu", TODAY);
  assert.equal(posts.length, 4);
  assert.deepEqual(Object.keys(posts[0]).sort(), ["date", "link", "outbound", "title"]);
  assert.deepEqual(
    [posts[0].title, posts[0].link, posts[0].date],
    ["[G마켓] 끝장세일 12/1~12/7 최대 70%", "https://www.ppomppu.co.kr/zboard/view.php?id=ppomppu&no=100", "2026-11-26"],
  );
  // 리디렉션으로 감싼 링크는 풀어서
  assert.deepEqual(posts[0].outbound, ["https://www.gmarket.co.kr/n/event/777", "https://www.coupang.com/vp/products/1"]);
  assert.ok(!JSON.stringify(posts).includes("닉네임123"));
  assert.ok(!JSON.stringify(posts).includes("본문 내용"));
});

test("커뮤니티 목록 HTML 파싱: postPattern에 맞는 글 링크 + 줄의 날짜", () => {
  const posts = parseCommunityBoard(CLIEN_LIST, "https://www.clien.net/service/board/jirum", TODAY, "/service/board/jirum/\\d+");
  assert.deepEqual(
    posts.map((p) => [p.title, p.link, p.date]),
    [
      ["[G마켓] 끝장세일 12/1~12/7 정리", "https://www.clien.net/service/board/jirum/9001?od=T31", "2026-11-27"],
      ["오늘 저녁 뭐 먹지", "https://www.clien.net/service/board/jirum/9002", "2026-11-27"],
    ],
  );
  assert.equal(rowDate("12:31", TODAY), TODAY);
  assert.equal(rowDate("26.11.20", TODAY), "2026-11-20");
  assert.equal(rowDate("12-30", TODAY), "2025-12-30"); // 미래 날짜면 작년 글
});

test("커뮤니티 도우미: 봇 확인 페이지·커뮤니티 도메인·공식몰 행사 링크·EUC-KR", () => {
  assert.ok(isChallengePage("<html><head><title>Just a moment...</title></head><body>cf_chl_opt</body></html>"));
  assert.ok(!isChallengePage(PPOMPPU_RSS));
  assert.ok(isCommunity("ppomppu.co.kr") && isCommunity("m.ruliweb.com") && isCommunity("https://www.clien.net/a"));
  assert.ok(!isCommunity("mk.co.kr"));
  assert.ok(isOfficialEventLink("https://www.gmarket.co.kr/n/event/777", "gmarket"));
  assert.ok(isOfficialEventLink("https://event.ssg.com/eventDetail.ssg?nevntId=1", "ssg"));
  assert.ok(!isOfficialEventLink("https://item.gmarket.co.kr/Item?goodscode=1", "gmarket")); // 상품 페이지
  assert.ok(!isOfficialEventLink("https://link.coupang.com/a/promotion", "coupang")); // 제휴 리디렉션
  assert.ok(!isOfficialEventLink("https://gmarket.fake.example/event/1", "gmarket"));
  assert.equal(unwrapLink("https://s.example/?url=https%3A%2F%2Fa.com%2Fb"), "https://a.com/b");
  // 뽐뿌 RSS 같은 EUC-KR 응답
  const euc = Buffer.from("3c3f786d6c2076657273696f6e3d22312e302220656e636f64696e673d226575632d6b72223f3e3c743eb3a1c0e5bcbcc0cf3c2f743e", "hex");
  assert.equal(decodeBody(euc), '<?xml version="1.0" encoding="euc-kr"?><t>끝장세일</t>');
  assert.equal(decodeBody(Buffer.from("c7d1", "hex"), "text/html; charset=EUC-KR"), "한");
});

test("기본 커뮤니티 감시 대상: 사이트별로 켜고 끌 수 있고, 디시·퀘이사존(403)은 꺼진 채, 펨코·아카라이브 수집기는 없음", async () => {
  assert.ok(COMMUNITY_SOURCES.every((s) => DEFAULT_SOURCES.includes(s)));
  assert.ok(COMMUNITY_SOURCES.every((s) => s.kind === "community" && s.brandId === COMMUNITY_BRAND_ID && !s.official && s.site));
  assert.deepEqual(COMMUNITY_SOURCES.filter((s) => !s.enabled).map((s) => s.site), ["퀘이사존", "디시인사이드"]);
  assert.ok(COMMUNITY_SOURCES.find((s) => s.site === "디시인사이드")?.note);
  assert.ok(!COMMUNITY_SOURCES.some((s) => /fmkorea|arca\.live/.test(s.url)));
  assert.ok(COMMUNITY_SOURCES.some((s) => s.url.includes("ppomppu.co.kr/rss.php")));
  // 같은 사이트의 게시판 둘은 주소로 구분
  assert.equal(new Set(COMMUNITY_SOURCES.map(sourceKey)).size, COMMUNITY_SOURCES.length);
  const store = new MemoryStore({ sources: [], events: [], candidates: [], siteRequests: [], reports: {} });
  const r = await syncDefaults(store);
  assert.ok(r.added.includes(`source:community|community|https://www.ppomppu.co.kr/rss.php?id=ppomppu`));
});

// ── 파이프라인 ──

const ppomppu: Source = { id: "pp", brandId: COMMUNITY_BRAND_ID, kind: "community", url: "https://www.ppomppu.co.kr/rss.php?id=ppomppu", site: "뽐뿌", official: false, enabled: true };
const clien: Source = {
  id: "cl",
  brandId: COMMUNITY_BRAND_ID,
  kind: "community",
  url: "https://www.clien.net/service/board/jirum",
  site: "클리앙",
  postPattern: "/service/board/jirum/\\d+",
  official: false,
  enabled: true,
};
const noNews: NewsSearch = { search: async () => [] };
const storeWith = (sources: Source[], events: SaleEvent[] = []) =>
  new MemoryStore({ sources: [...sources], events: [...events], candidates: [], siteRequests: [], reports: {} });

/** 게시판 주소별 응답. 공식몰 페이지는 officialHtml (없으면 403) */
function boardFetcher(opts: { officialHtml?: string; blocked?: string[] } = {}): Fetcher & { opened: string[] } {
  const opened: string[] = [];
  return {
    opened,
    allowed: async (url) => !(opts.blocked ?? []).some((b) => url.startsWith(b)),
    get: async (url) => {
      opened.push(url);
      if (url.startsWith("https://www.ppomppu.co.kr/rss.php")) return PPOMPPU_RSS;
      if (url.startsWith("https://www.clien.net/service/board/jirum") && !/jirum\/\d/.test(url)) return CLIEN_LIST;
      if (url.includes("gmarket.co.kr") && opts.officialHtml) return opts.officialHtml;
      if (url.includes("clien.net/service/board/jirum/")) return `<html><body><p>글 본문</p><a href="https://www.musinsa.com/">무신사</a></body></html>`;
      throw new Error("HTTP 403");
    },
  };
}

test("커뮤니티만: 서로 다른 글 2건(뽐뿌·클리앙) → 승인 대기 '커뮤니티 단서', 확정·등록 없음", async () => {
  const store = storeWith([ppomppu, clien]);
  const fetcher = boardFetcher(); // 공식몰 링크는 열려도 403
  const s = await runCrawl(store, { fetcher, news: noNews }, { today: TODAY, now: "t" });
  assert.equal(store.data.events.length, 0);
  assert.deepEqual([s.created, s.confirmed], [[], []]);
  assert.equal(store.data.candidates.length, 1);
  const c = store.data.candidates[0];
  assert.deepEqual(
    [c.brandId, c.title, c.start, c.end, c.reason, c.relatedEventId],
    ["gmarket", "끝장세일", "2026-12-01", "2026-12-07", "커뮤니티 단서 · 뽐뿌 1건, 클리앙 1건", undefined],
  );
  assert.ok(!c.snippet.includes("닉네임"));
  const pp = store.data.sources.find((x) => x.id === "pp")!;
  assert.equal(pp.lastError, "");
  // 9월 글(오래됨)과 '거래액 기록' 글(지난 행사)은 버림
  assert.match(pp.lastResult!, /^글 4개 → 최근 3개 \(지난 행사·결과 글 1개 제외\) → 브랜드·행사 일치 1건/);
  assert.match(pp.lastResult!, /공식몰 링크 1건 열람 \(기간 찾음 0건\)/);
  assert.match(pp.lastResult!, /공식몰 근거 등록 0 · 확정 0 · 대기 1/);
  // 클리앙 글은 RSS 요약이 없어 글을 열어 링크만 확인 (공식몰 링크 아님)
  assert.ok(fetcher.opened.includes("https://www.clien.net/service/board/jirum/9001?od=T31"));
});

test("커뮤니티: 상품 하나의 '특가' 글은 행사 단서로 보지 않는다", async () => {
  const rss = (n: number) =>
    `<rss><channel>${Array.from({ length: n }, (_, i) => `<item><title>[G마켓] 삼성 노트북 특가 12/5 하루</title><link>https://www.ppomppu.co.kr/v?no=${i}</link><pubDate>Thu, 26 Nov 2026 10:00:00 +0900</pubDate></item>`).join("")}</channel></rss>`;
  const store = storeWith([ppomppu]);
  await runCrawl(store, { fetcher: { allowed: async () => true, get: async () => rss(3) }, news: noNews }, { today: TODAY, now: "t" });
  assert.equal(store.data.candidates.length, 0);
  assert.match(store.data.sources[0].lastResult!, /브랜드·행사 일치 0건/);
});

test("커뮤니티만: 글 1건이면 승인 대기에도 올리지 않는다", async () => {
  const store = storeWith([ppomppu]);
  await runCrawl(store, { fetcher: boardFetcher(), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(store.data.candidates.length, 0);
  assert.match(store.data.sources[0].lastResult!, /글 1건뿐 1/);
});

test("커뮤니티: 이미 확정된 같은 행사면 다시 묻지 않고, 예상 일정이면 그 일정 확인 요청", async () => {
  const confirmed: SaleEvent = {
    id: "c1",
    brandId: "gmarket",
    title: "끝장세일",
    start: "2026-12-01",
    end: "2026-12-07",
    status: "confirmed",
    sourceUrl: "https://n.example",
    verifiedAt: "t0",
    origin: "manual",
  };
  const a = storeWith([ppomppu, clien], [confirmed]);
  await runCrawl(a, { fetcher: boardFetcher(), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(a.data.candidates.length, 0);
  assert.equal(a.data.events[0].status, "confirmed");

  const expected: SaleEvent = { ...confirmed, id: "x1", status: "expected", origin: "pattern", start: "2026-12-02", end: "2026-12-08" };
  const b = storeWith([ppomppu, clien], [expected]);
  await runCrawl(b, { fetcher: boardFetcher(), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(b.data.events[0].status, "expected"); // 커뮤니티만으로는 확정하지 않음
  assert.equal(b.data.candidates.length, 1);
  assert.deepEqual([b.data.candidates[0].relatedEventId, b.data.candidates[0].reason], ["x1", "커뮤니티 단서 · 뽐뿌 1건, 클리앙 1건 · 예상 일정 확인"]);
});

test("커뮤니티: 글 속 공식몰 행사 페이지에서 기간을 읽으면 공식 근거(page)로 등록", async () => {
  const officialHtml = `<html><body><h1>G마켓 끝장세일</h1><p>행사 기간 2026.12.01 ~ 2026.12.07</p><p>다른 이벤트 2027.03.01 ~ 2027.03.03</p></body></html>`;
  const store = storeWith([ppomppu]);
  const fetcher = boardFetcher({ officialHtml });
  const s = await runCrawl(store, { fetcher, news: noNews }, { today: TODAY, now: "t" });
  assert.ok(fetcher.opened.includes("https://www.gmarket.co.kr/n/event/777"));
  assert.ok(!fetcher.opened.some((u) => u.includes("coupang.com/vp/products"))); // 상품 페이지는 열지 않음
  assert.equal(s.created.length, 1);
  const e = store.data.events[0];
  assert.deepEqual(
    [e.brandId, e.title, e.start, e.end, e.status, e.basis, e.sourceUrl],
    ["gmarket", "끝장세일", "2026-12-01", "2026-12-07", "confirmed", "page", "https://www.gmarket.co.kr/n/event/777"],
  );
  assert.equal(store.data.candidates.length, 0);
  assert.match(store.data.sources[0].lastResult!, /공식몰 링크 1건 열람 \(기간 찾음 1건\).*공식몰 근거 등록 1/);
});

test("커뮤니티 진단: robots.txt 차단·HTTP 403·봇 확인 페이지·글 0개를 감시 대상별로 남긴다", async () => {
  const blocked = storeWith([ppomppu]);
  const s1 = await runCrawl(blocked, { fetcher: boardFetcher({ blocked: ["https://www.ppomppu.co.kr/"] }), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(blocked.data.sources[0].lastError, "robots.txt 차단 (수집하지 않음)");
  assert.deepEqual(s1.sources, [{ id: "pp", status: "robots-blocked" }]);

  const forbidden = storeWith([{ ...ppomppu, url: "https://quasarzone.com/bbs/qb_saleinfo" }]);
  await runCrawl(forbidden, { fetcher: boardFetcher(), news: noNews }, { today: TODAY, now: "t" });
  assert.equal(forbidden.data.sources[0].lastError, "HTTP 403");

  const challenge: Fetcher = { allowed: async () => true, get: async () => "<html><head><title>Just a moment...</title></head></html>" };
  const cf = storeWith([ppomppu]);
  await runCrawl(cf, { fetcher: challenge, news: noNews }, { today: TODAY, now: "t" });
  assert.match(cf.data.sources[0].lastError!, /봇 확인 페이지/);

  const empty: Fetcher = { allowed: async () => true, get: async () => "<rss><channel></channel></rss>" };
  const e = storeWith([ppomppu]);
  const s4 = await runCrawl(e, { fetcher: empty, news: noNews }, { today: TODAY, now: "t" });
  assert.equal(e.data.sources[0].lastError, "글 0개 (주소·형식 확인 필요)");
  assert.deepEqual(s4.sources, [{ id: "pp", status: "empty" }]);
});

test("커뮤니티 글은 뉴스 합의의 언론사로 세지 않는다", async () => {
  const newsSrc: Source = { id: "n", brandId: "oliveyoung", kind: "news", url: "https://www.oliveyoung.co.kr", query: "올영세일", eventName: "올영세일", official: false, enabled: true };
  const store = storeWith([newsSrc]);
  const item = (title: string, publisher: string) => ({ title, description: "", link: `https://${publisher}/1`, publisher, date: "2026-11-27" });
  await runCrawl(
    store,
    { fetcher: { allowed: async () => true, get: async () => "" }, news: { search: async () => [item("올리브영 올영세일 12월 1~7일", "news.example"), item("올영세일 12월 1~7일", "ppomppu.co.kr"), item("올영세일 1~7일", "clien.net")] } },
    { today: TODAY, now: "t" },
  );
  assert.equal(store.data.events.length, 0); // 언론 1곳 + 커뮤니티 2곳 → 자동 등록 아님
  assert.equal(store.data.candidates[0].reason, "언론 1곳만 보도");
  assert.match(store.data.sources[0].lastResult!, /커뮤니티 2건 제외/);
});
