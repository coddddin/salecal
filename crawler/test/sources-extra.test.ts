import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import type { Source } from "../../src/data/types";
import { daumErrorMessage, daumSearch, daumSources, parseDaumSearch } from "../daum";
import type { Fetcher } from "../fetch";
import { matchesQuery, publisherFeeds, queryTerms, type PublisherFeed } from "../feeds";
import { resetHostClock, setSleep } from "../http";
import { combineNews, dedupeNews, describeStats, similarTitle, siteKey, type NewsItem, type NewsSearch } from "../news";
import { runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const TODAY = "2026-11-28";
const realFetch = globalThis.fetch;
let calls: string[] = [];

beforeEach(() => {
  calls = [];
  resetHostClock();
  setSleep(async () => {}, { random: () => 0, now: () => 0 });
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setSleep();
});

function stubFetch(make: () => Response) {
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push(`${String(url)} ${new Headers(init?.headers).get("authorization") ?? ""}`);
    return make();
  }) as typeof fetch;
}

// ── Daum(카카오) 검색 API ──

const DAUM_WEB = {
  meta: { total_count: 3, pageable_count: 3, is_end: true },
  documents: [
    {
      title: "올리브영, &lt;b&gt;올영세일&lt;/b&gt; 12월 1~7일 &amp; 최대 70%",
      contents: "<b>올영세일</b>을 12월 1일부터 7일까지 연다 &quot;역대 최대&quot;",
      url: "https://www.hankyung.com/article/2026112712345",
      datetime: "2026-11-27T23:30:00.000+09:00",
    },
    { title: "<b>올영세일</b> 후기", contents: "x", url: "https://blog.naver.com/abc/22334455", datetime: "2026-11-26T10:00:00.000+09:00" },
    { title: "제목", contents: "주소 없음", url: "", datetime: "2026-11-26T10:00:00.000+09:00" },
  ],
};
const DAUM_BLOG = {
  documents: [
    {
      title: "<b>올영세일</b> 12/1~12/7 정리",
      contents: "이번 <b>올영세일</b> &lt;장바구니&gt;",
      url: "https://somebody.tistory.com/88",
      blogname: "뷰티 &amp; 일상",
      datetime: "2026-11-27T01:00:00.000+09:00",
    },
  ],
};

test("Daum 검색 파싱: 태그·엔터티 제거, 시각 → 한국 날짜, 언론사·성격", () => {
  const web = parseDaumSearch(DAUM_WEB, "web");
  assert.equal(web.length, 2); // 주소 없는 문서는 버림
  assert.deepEqual(web[0], {
    title: "올리브영, 올영세일 12월 1~7일 & 최대 70%",
    description: '올영세일을 12월 1일부터 7일까지 연다 "역대 최대"',
    link: "https://www.hankyung.com/article/2026112712345",
    publisher: "hankyung.com",
    date: "2026-11-27",
    kind: "web", // 언론사인지는 combineNews가 정한다
    channel: "웹",
  });
  // 웹문서로 나온 네이버 블로그 글: 처음부터 이용자 글, 블로그 아이디까지 붙여 따로 센다
  assert.deepEqual([web[1].kind, web[1].channel, web[1].publisher], ["ugc", "블로그", "blog.naver.com/abc"]);

  const blog = parseDaumSearch(DAUM_BLOG, "blog");
  assert.deepEqual(
    [blog[0].title, blog[0].description, blog[0].publisher, blog[0].kind, blog[0].channel, blog[0].date],
    ["올영세일 12/1~12/7 정리", "이번 올영세일 <장바구니>", "somebody.tistory.com/뷰티 & 일상", "ugc", "블로그", "2026-11-27"],
  );
  const cafe = parseDaumSearch({ documents: [{ ...DAUM_BLOG.documents[0], url: "https://cafe.daum.net/x/1", cafename: "쇼핑카페" }] }, "cafe");
  assert.deepEqual([cafe[0].publisher, cafe[0].channel], ["cafe.daum.net/쇼핑카페", "카페"]);
  // 자정 넘은 KST 시각은 그날 날짜로 (UTC로 읽으면 하루 전)
  assert.equal(parseDaumSearch({ documents: [{ ...DAUM_WEB.documents[0], datetime: "2026-12-01T00:10:00.000+09:00" }] }, "web")[0].date, "2026-12-01");
  assert.deepEqual(parseDaumSearch(null, "web"), []);
});

test("Daum 검색원: 키가 없으면 쓰지 않음, 있으면 웹·블로그·카페 세 개 (KakaoAK 헤더, 최신순 50건)", async () => {
  assert.deepEqual(daumSources(undefined), []);
  assert.deepEqual(daumSources("  "), []);
  const list = daumSources("KEY123");
  assert.deepEqual(
    list.map((s) => s.name),
    ["Daum 웹", "Daum 블로그", "Daum 카페"],
  );
  stubFetch(() => new Response(JSON.stringify(DAUM_BLOG), { status: 200, headers: { "content-type": "application/json" } }));
  const items = await list[1].search("올영세일");
  assert.equal(items.length, 1);
  assert.deepEqual(calls, [
    `https://dapi.kakao.com/v2/search/blog?query=${encodeURIComponent("올영세일")}&sort=recency&size=50&page=1 KakaoAK KEY123`,
  ]);
});

test("Daum 검색원: 401이면 키 확인 안내를 남기고, 같은 실행의 다음 검색은 요청하지 않는다", async () => {
  stubFetch(() => new Response(JSON.stringify({ errorType: "AccessDeniedError", message: "wrong appKey(x) format" }), { status: 401 }));
  const web = daumSearch("BAD", "web");
  await assert.rejects(web.search("a"), /^Error: Daum 웹 HTTP 401: REST API 키가 맞지 않음 \(GitHub Secrets의 KAKAO_REST_API_KEY 확인\) \(wrong appKey\(x\) format\)$/);
  await assert.rejects(web.search("b"), /이후 요청 생략/);
  assert.equal(calls.length, 1);

  // combineNews 진단에 그대로 보인다 (다른 검색원은 계속)
  const ok: NewsSearch = { name: "Google", search: async () => [] };
  const r = await combineNews([ok, daumSearch("BAD", "blog")]).searchDetailed!("q");
  assert.match(describeStats(r.stats), /^Google 0, 실패: Daum 블로그 HTTP 401: REST API 키가 맞지 않음/);
  assert.equal(daumErrorMessage("Daum 카페", 429), "Daum 카페 HTTP 429: 호출 한도 초과 (오늘 할당량을 다 썼을 수 있음)");
});

// ── 검색원 합치기: 원문 링크 우선, 웹문서 성격 정하기 ──

const it = (p: Partial<NewsItem>): NewsItem => ({ title: "t", description: "", link: "https://x.example/1", publisher: "x.example", date: "2026-11-27", ...p });

test("같은 기사 중복 제거: 같은 언론사 + 비슷한 제목이면 원문 링크가 있는 쪽을 남긴다", () => {
  assert.equal(siteKey("news.mt.co.kr"), "mt.co.kr");
  assert.equal(siteKey("www.hankyung.com"), "hankyung.com");
  assert.ok(similarTitle("G마켓, '끝장세일' 1~7일 진행", "G마켓 끝장세일 1~7일 진행"));
  assert.ok(!similarTitle("G마켓 끝장세일", "G마켓 빅스마일데이"));
  const google = it({ title: "G마켓, '끝장세일' 12월 1~7일 진행", link: "https://news.google.com/rss/articles/abc", publisher: "mt.co.kr" });
  const original = it({ title: "G마켓 끝장세일 12월 1~7일 진행", link: "https://news.mt.co.kr/mtview.php?no=1", publisher: "news.mt.co.kr", description: "요약" });
  const other = it({ title: "G마켓 끝장세일 12월 1~7일 진행", link: "https://www.hankyung.com/a/1", publisher: "hankyung.com" });
  const out = dedupeNews([google, other, original]);
  assert.equal(out.length, 2);
  assert.equal(out[0].link, "https://news.mt.co.kr/mtview.php?no=1"); // 자리는 그대로, 원문 링크로 바뀜
  assert.equal(out[0].description, "요약");
  // 원문이 먼저 왔으면 그대로 (뒤의 Google 링크는 버림)
  assert.equal(dedupeNews([original, google])[0].link, original.link);
});

test("combineNews: 웹문서는 언론사 도메인(목록 + 이번 실행 뉴스 검색원)이면 언론 보도, 아니면 이용자 글", async () => {
  const google: NewsSearch = { name: "Google", search: async () => [it({ title: "a", publisher: "smallnews.example", link: "https://news.google.com/rss/articles/1" })] };
  const web: NewsSearch = {
    name: "Daum 웹",
    search: async () => [
      it({ title: "b", link: "https://www.hankyung.com/a/2", publisher: "hankyung.com", kind: "web" }),
      it({ title: "c", link: "https://smallnews.example/3", publisher: "smallnews.example", kind: "web" }),
      it({ title: "d", link: "https://shop.example/4", publisher: "shop.example", kind: "web" }),
      it({ title: "e", link: "https://www.ppomppu.co.kr/5", publisher: "ppomppu.co.kr", kind: "web" }),
    ],
  };
  const items = await combineNews([google, web]).search("q");
  assert.deepEqual(
    items.map((x) => [x.title, x.kind ?? "press"]),
    [
      ["a", "press"],
      ["b", "press"],
      ["c", "press"], // Google 뉴스가 보도한 도메인
      ["d", "ugc"],
      ["e", "ugc"],
    ],
  );
});

// ── 언론사 RSS ──

const rss = (items: [string, string, string][]) =>
  `<?xml version="1.0" encoding="utf-8"?><rss><channel>${items
    .map(([t, l, d]) => `<item><title><![CDATA[${t}]]></title><link>${l}</link><description>${d}</description><pubDate>Fri, 27 Nov 2026 09:00:00 +0900</pubDate></item>`)
    .join("")}</channel></rss>`;

test("언론사 RSS: 한 번만 받아 검색어(브랜드 별칭 포함)로 거르고, 나쁜 피드는 진단만 남긴다", async () => {
  const feeds: PublisherFeed[] = [
    { name: "A 경제", url: "https://rss.a.example/economy.xml", enabled: true, verified: true },
    { name: "B 경제", url: "https://b.example/rss", enabled: true, verified: false },
    { name: "C 막힘", url: "https://c.example/rss", enabled: true, verified: false },
    { name: "D 꺼짐", url: "https://d.example/rss", enabled: false, verified: false },
    { name: "보도자료", url: "https://api.wire.example/rss/all", enabled: true, verified: false, release: true },
  ];
  const got: string[] = [];
  const fetcher: Fetcher = {
    allowed: async (u) => !u.startsWith("https://c."),
    get: async (u) => {
      got.push(u);
      if (u.startsWith("https://b.")) throw new Error("HTTP 404");
      if (u.includes("wire")) return rss([["지마켓, 연말 '끝장세일' 개최", "https://www.wire.example/newsRead.php?no=9", "보도자료"]]);
      return rss([
        ["G마켓 끝장세일 12월 1~7일", "https://www.a.example/news/1", "요약"],
        ["쿠팡 와우 세일", "https://www.a.example/news/2", "다른 브랜드"],
      ]);
    },
  };
  const p = publisherFeeds(fetcher, feeds);
  assert.deepEqual(queryTerms("G마켓 할인 행사"), [["g마켓", "지마켓", "gmarket"]]);
  assert.ok(matchesQuery({ title: "GMARKET 세일", description: "" }, queryTerms("G마켓 할인 행사")));
  const r1 = await p.search("G마켓 할인 행사");
  const r2 = await p.search("끝장세일");
  assert.deepEqual(got.sort(), ["https://api.wire.example/rss/all", "https://b.example/rss", "https://rss.a.example/economy.xml"]); // 한 번씩만
  assert.deepEqual(
    r1.map((x) => [x.title, x.publisher, x.kind, x.channel]),
    [
      ["G마켓 끝장세일 12월 1~7일", "a.example", "press", undefined], // 피드 도메인(rss.a.example)이 아니라 기사 도메인
      ["지마켓, 연말 '끝장세일' 개최", "wire.example", "press", "보도자료"],
    ],
  );
  assert.equal(r2.length, 2);
  assert.deepEqual(p.status(), [
    { name: "A 경제", url: "https://rss.a.example/economy.xml", count: 2 },
    { name: "B 경제", url: "https://b.example/rss", count: 0, error: "HTTP 404" },
    { name: "C 막힘", url: "https://c.example/rss", count: 0, error: "robots.txt가 막음" },
    { name: "보도자료", url: "https://api.wire.example/rss/all", count: 1 },
  ]);

  const dead = publisherFeeds({ allowed: async () => true, get: async () => Promise.reject(new Error("HTTP 500")) }, feeds.slice(0, 1));
  await assert.rejects(dead.search("x"), /하나도 못 받음/);
});

test("언론사 RSS: 응답 없는 피드는 시간 상한 뒤 '시간 초과'로 남기고 받은 피드로 계속", async () => {
  const feeds: PublisherFeed[] = [
    { name: "빠름", url: "https://fast.example/rss", enabled: true, verified: true },
    { name: "멈춤", url: "https://slow.example/rss", enabled: true, verified: false },
  ];
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: (u) => (u.includes("slow") ? new Promise<string>(() => {}) : Promise.resolve(rss([["G마켓 끝장세일", "https://fast.example/1", "d"]]))),
  };
  const p = publisherFeeds(fetcher, feeds, 30);
  assert.equal((await p.search("끝장세일")).length, 1);
  assert.deepEqual(
    p.status().map((s) => [s.name, s.count, s.error]),
    [
      ["빠름", 1, undefined],
      ["멈춤", 0, "시간 초과 (0초)"],
    ],
  );
});

// ── 블로그·카페(UGC)는 합의에 세지 않고 단서로 ──

const oySrc: Source = { id: "n", brandId: "oliveyoung", kind: "news", url: "https://www.oliveyoung.co.kr", query: "올영세일", eventName: "올영세일", official: false, enabled: true };
const storeWith = (sources: Source[]) => new MemoryStore({ sources: [...sources], events: [], candidates: [], siteRequests: [], reports: {} });
const blog = (n: number, extra: Partial<NewsItem> = {}): NewsItem =>
  it({ title: `올영세일 12/1~12/7 정리 ${n}`, link: `https://b${n}.tistory.com/1`, publisher: `b${n}.tistory.com/블로그${n}`, kind: "ugc", channel: "블로그", ...extra });
const noOpen: Fetcher = { allowed: async () => false, get: async () => "" };

test("UGC: 언론 1곳 + 블로그 2곳이 같은 기간이어도 자동 등록하지 않는다 (블로그는 합의에 안 셈)", async () => {
  const store = storeWith([oySrc]);
  const s = await runCrawl(
    store,
    { fetcher: noOpen, news: { search: async () => [it({ title: "올리브영 올영세일 12월 1~7일", publisher: "news.example", link: "https://news.example/1" }), blog(1), blog(2)] } },
    { today: TODAY, now: "t" },
  );
  assert.deepEqual([store.data.events.length, s.created], [0, []]);
  assert.equal(store.data.candidates.length, 1); // 뉴스 쪽과 같은 후보 (중복 없음)
  assert.match(store.data.sources[0].lastResult!, /\(블로그·카페 2건 단서 → 일치 2건\) → 최근·검색어 일치 1건/);
});

test("UGC: 블로그만 2곳이면 승인 대기 '커뮤니티 단서 · 블로그 2건', 같은 블로그 글 2개는 한 건", async () => {
  const store = storeWith([oySrc]);
  await runCrawl(store, { fetcher: noOpen, news: { search: async () => [blog(1), blog(2)] } }, { today: TODAY, now: "t" });
  assert.equal(store.data.events.length, 0);
  assert.deepEqual(
    store.data.candidates.map((c) => [c.title, c.start, c.end, c.reason]),
    [["올영세일", "2026-12-01", "2026-12-07", "커뮤니티 단서 · 블로그 2건"]],
  );

  const same = storeWith([oySrc]);
  await runCrawl(same, { fetcher: noOpen, news: { search: async () => [blog(1), blog(1, { link: "https://b1.tistory.com/2", title: "올영세일 12/1~12/7 2탄" })] } }, { today: TODAY, now: "t" });
  assert.equal(same.data.candidates.length, 0);
});

test("UGC: 웹 검색 결과가 브랜드 공식몰 행사 페이지면 열어서 공식 근거로 등록", async () => {
  const opened: string[] = [];
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: async (u) => {
      opened.push(u);
      return "<html><body><h1>올영세일</h1><p>올영세일 기간 2026.12.01 ~ 2026.12.07 최대 70% 세일</p></body></html>";
    },
  };
  const store = storeWith([oySrc]);
  await runCrawl(
    store,
    {
      fetcher,
      news: {
        search: async () => [
          it({ title: "올영세일 기획전", link: "https://www.oliveyoung.co.kr/store/event/getEventDetail.do?evtNo=1", publisher: "oliveyoung.co.kr", kind: "ugc", channel: "웹" }),
        ],
      },
    },
    { today: TODAY, now: "t" },
  );
  assert.deepEqual(opened, ["https://www.oliveyoung.co.kr/store/event/getEventDetail.do?evtNo=1"]);
  assert.deepEqual(
    store.data.events.map((e) => [e.title, e.start, e.end, e.basis]),
    [["올영세일", "2026-12-01", "2026-12-07", "page"]],
  );
  assert.match(store.data.sources[0].lastResult!, /공식몰 링크 1건 열람 \(기간 찾음 1건\)/);
});

// ── 새 행사 찾기 2단계: 원문 링크를 주는 검색원으로 재검색 ──

test("새 행사 찾기: Google 링크뿐인 이름을 재검색하면 Daum 웹의 원문 언론 기사를 열어 날짜를 찾는다", async () => {
  const gSrc: Source = { id: "g", brandId: "gmarket", kind: "discover", url: "https://www.gmarket.co.kr", query: "G마켓 할인 행사", official: false, enabled: true };
  const google: NewsSearch = {
    name: "Google",
    search: async (q) =>
      q === "G마켓 할인 행사"
        ? Array.from({ length: 4 }, (_, i) => it({ title: `G마켓, '끝장세일' 진행 ${i}`, link: `https://news.google.com/rss/articles/x${i}`, publisher: `g${i}.example` }))
        : [],
  };
  const daumWeb: NewsSearch = {
    name: "Daum 웹",
    search: async (q) =>
      q === "G마켓 끝장세일"
        ? [
            it({ title: "G마켓 끝장세일 개막", link: "https://www.hankyung.com/article/1", publisher: "hankyung.com", kind: "web" }),
            it({ title: "G마켓 끝장세일 시작", link: "https://www.mk.co.kr/news/1", publisher: "mk.co.kr", kind: "web" }),
            it({ title: "G마켓 끝장세일 득템", link: "https://shop.example/1", publisher: "shop.example", kind: "web" }), // 언론사 아님 → 단서만
          ]
        : [],
  };
  const opened: string[] = [];
  const fetcher: Fetcher = {
    allowed: async (u) => !u.includes("news.google.com"),
    get: async (u) => {
      opened.push(u);
      return `<html><body><div id="articleBody">${"G마켓 소식. ".repeat(20)} G마켓은 12월 1일부터 7일까지 '끝장세일'을 연다.</div></body></html>`;
    },
  };
  const store = storeWith([gSrc]);
  const r = await runCrawl(store, { fetcher, news: combineNews([google, daumWeb]) }, { today: TODAY, now: "t" });
  assert.deepEqual(opened.sort(), ["https://www.hankyung.com/article/1", "https://www.mk.co.kr/news/1"]);
  assert.deepEqual(r.discovered, [{ brandId: "gmarket", name: "끝장세일", start: "2026-12-01", end: "2026-12-07" }]);
  assert.match(store.data.sources[0].lastResult!, /이름 재검색 1회 \(원문 기사 2건 추가\)/);
});
