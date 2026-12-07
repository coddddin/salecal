import assert from "node:assert/strict";
import { test } from "node:test";
import type { HistoryEntry } from "../../src/data/history/types";
import type { SaleEvent, Source } from "../../src/data/types";
import type { Fetcher } from "../fetch";
import { articleSnippets } from "../html";
import { canonicalName, extractSaleNames, groupSameSales, matchKnownName, normalizeSaleName, sameSale } from "../names";
import type { NewsItem } from "../news";
import { DISCOVER_FOLLOW_PER_NAME, NEWS_MAX_ARTICLES, runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const MUSINSA = ["무신사"];
const OY = ["올리브영", "올영"];
const ABLY = ["에이블리"];
const HYUNDAI = ["현대백화점"];
const KURLY = ["컬리", "마켓컬리"];
const OHOU = ["오늘의집"];
const SSG = ["SSG닷컴", "SSG", "쓱닷컴"];

// ── 이름 정리·쓰레기 거르기 (첫 실행에서 실제로 나온 이름) ──

test("이름 정리: 가운데 낀 연도 낱말을 지운다 ('무진장 26 겨울 블프')", () => {
  assert.equal(normalizeSaleName("무진장 26 겨울 블프", MUSINSA), "무진장 겨울 블프");
  assert.equal(normalizeSaleName("무진장 '26 겨울 블프", MUSINSA), "무진장 겨울 블프");
  assert.deepEqual(
    extractSaleNames("무신사, '무진장 26 겨울 블프' 진행", MUSINSA).map((n) => n.name),
    ["무진장 겨울 블프"],
  );
});

test("이름 거르기: 문장 조각은 행사 이름이 아님 ('어워즈 공개하고 연말 세일')", () => {
  assert.equal(normalizeSaleName("어워즈 공개하고 연말 세일", OY), null);
  assert.deepEqual(extractSaleNames("올리브영, '어워즈 공개하고 연말 세일' 진행", OY), []);
  assert.deepEqual(extractSaleNames("올리브영 어워즈 공개하고 연말 세일 진행", OY), []);
  assert.equal(normalizeSaleName("앱에서 만나는 연말 세일", OY), null);
  // 진짜 이름은 그대로
  assert.equal(normalizeSaleName("연말 뷰티 대전", OY), "연말 뷰티 대전");
  assert.equal(normalizeSaleName("윈터 패션 쓱세일", SSG), "윈터 패션 쓱세일");
  assert.equal(normalizeSaleName("끝장세일", ["G마켓"]), "끝장세일");
});

// ── 같은 행사의 다른 이름 합치기 ──

test("이름 합치기: 연도·계절 순서·띄어쓰기·블프 별칭이 달라도 같은 키", () => {
  const k = (n: string, a = MUSINSA) => canonicalName(n, a).key;
  const base = k("무진장 겨울 블랙프라이데이");
  for (const v of ["무진장 26 겨울 블프", "무진장 2026 겨울 블프", "겨울 무진장 블프", "무진장겨울블랙 프라이데이", "무신사 무진장 겨울 블프"]) {
    assert.equal(k(v), base, v);
  }
  assert.notEqual(k("무진장 여름 블프"), base);
  // 에블프 = 에이블리 블랙프라이데이 = (에이블리 기사 속) 블랙프라이데이
  assert.equal(k("에블프", ABLY), k("에이블리 블랙프라이데이", ABLY));
  assert.equal(k("블랙프라이데이", ABLY), k("에블프", ABLY));
  // 붙어 있는 브랜드명: 컬리뷰티페스타 = 뷰티 페스타 (컬리)
  assert.equal(k("컬리뷰티페스타", KURLY), k("뷰티 페스타", KURLY));
  // 흔한 말만 남는 이름은 브랜드를 떼지 않음 (올영세일 ≠ 세일)
  assert.equal(canonicalName("올영세일", OY).core, "올영세일");
});

test("이름 합치기: 다른 행사는 합치지 않는다", () => {
  const same = (a: string, b: string, al: string[]) => sameSale(canonicalName(a, al), canonicalName(b, al));
  assert.equal(same("올영세일", "올영데이", OY), false);
  assert.equal(same("무진장 겨울", "무진장 여름", MUSINSA), false);
  assert.equal(same("윈터 패션 쓱세일", "쓱데이", SSG), false);
  assert.equal(same("쓱 장보기 페스타", "윈터 패션 쓱세일", SSG), false);
  assert.equal(same("끝장세일", "월첫세일", ["G마켓"]), false);
  assert.equal(same("컬리푸드페스타", "컬리뷰티페스타", KURLY), false);
});

test("이름 합치기: 묶음 (한정어 없는 이름은 묶음이 하나일 때만 붙는다)", () => {
  const items = [
    { name: "무진장 26 겨울 블프", weight: 7 },
    { name: "무진장 겨울 블프", weight: 5 },
    { name: "무진장 블프", weight: 3 },
    { name: "무진장 블랙프라이데이", weight: 1 },
  ];
  const g = groupSameSales(items, MUSINSA);
  assert.equal(g.length, 1);
  assert.equal(g[0].members.length, 4);
  // 겨울·여름 둘 다 있으면 한정어 없는 이름은 어느 쪽인지 몰라 따로
  const g2 = groupSameSales([...items, { name: "무진장 여름", weight: 1 }], MUSINSA);
  assert.deepEqual(
    g2.map((x) => x.members.map((m) => m.name)),
    [["무진장 26 겨울 블프", "무진장 겨울 블프"], ["무진장 여름"], ["무진장 블프", "무진장 블랙프라이데이"]],
  );
});

test("알려진 이름 찾기: 과거 기록·패턴·감시 이름과 맞춘다", () => {
  assert.equal(matchKnownName("무진장 26 겨울 블프", ["무진장", "무진장 여름", "무진장 겨울"], MUSINSA), "무진장 겨울");
  assert.equal(matchKnownName("에블프", ["에이블리 블랙프라이데이"], ABLY), "에이블리 블랙프라이데이");
  assert.equal(matchKnownName("블랙프라이데이", ["에이블리 블랙프라이데이"], ABLY), "에이블리 블랙프라이데이");
  // 괄호 속 별칭
  assert.equal(matchKnownName("더 세일", ["겨울 정기세일 (더 세일)", "현대백화점 더 세일"], HYUNDAI), "겨울 정기세일 (더 세일)");
  assert.equal(matchKnownName("집요한세일 블랙프라이데이", ["집요한세일"], OHOU), "집요한세일");
  assert.equal(matchKnownName("뷰티페스타", ["컬리푸드페스타", "컬리뷰티페스타"], KURLY), "컬리뷰티페스타");
  // 월 한정어: 5월 회차와 11월 회차 중 한정어가 같은 것
  assert.equal(matchKnownName("빅스마일데이", ["빅스마일데이 (5월)", "빅스마일데이"], ["G마켓"]), "빅스마일데이");
  // 모르는 행사
  assert.equal(matchKnownName("끝장세일", ["빅스마일데이", "월첫세일"], ["G마켓"]), undefined);
  assert.equal(matchKnownName("메가뷰티쇼", ["쿠가세", "쿠패세"], ["쿠팡"]), undefined);
  assert.equal(matchKnownName("윈터 패션 쓱세일", ["쓱데이"], SSG), undefined);
});

test("기사 발췌: 여러 검색어 중 하나라도 들어간 문장", () => {
  const html = `<article>${"무신사 소식. ".repeat(30)}무신사는 '무진장 겨울 블랙프라이데이'를 12월 1일부터 11일까지 연다. 다른 문장.</article>`;
  assert.match(articleSnippets(html, ["무진장 겨울 블프", "무진장 겨울 블랙프라이데이"]), /12월 1일부터 11일까지/);
  assert.equal(articleSnippets(html, ["무진장 겨울 블프"]), "");
});

// ── 새 행사 찾기 2단계: 본문에서 이름 주변 날짜 ──

const TODAY = "2026-11-28";
const item = (p: Partial<NewsItem>): NewsItem => ({ title: "", description: "", link: "", publisher: "", date: "2026-11-27", ...p });
const store = (sources: Source[], events: SaleEvent[] = []) => new MemoryStore({ sources, events, candidates: [], siteRequests: [], reports: {} });
const disc = (brandId: string, query: string): Source => ({ id: `${brandId}-disc`, brandId, kind: "discover", url: "https://x.example", query, official: false, enabled: true });
const body = (text: string) => `<html><body><div id="articleBody">${"기사 머리말입니다. ".repeat(30)}${text}</div></body></html>`;

test("새 행사 찾기: 변형 이름을 합치고, 과거 기록의 이름('무진장 겨울')으로 예상 일정을 확정", async () => {
  const history: HistoryEntry[] = [
    { brandId: "musinsa", series: "무진장 겨울", start: "2025-11-16", end: "2025-11-26", sourceUrl: "https://h.example/1", confidence: "press" },
  ];
  const expected: SaleEvent = {
    id: "exp",
    brandId: "musinsa",
    title: "무진장 겨울",
    start: "2026-11-22",
    end: "2026-12-02",
    status: "expected",
    origin: "pattern",
    sourceUrl: "https://h.example/1",
    verifiedAt: "t0",
  };
  const s = store([disc("musinsa", "무신사 할인 행사")], [expected]);
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: async (url) => body(url.includes("a.com") || url.includes("b.com") ? "무신사는 '무진장 겨울 블랙프라이데이'를 11월 22일부터 12월 2일까지 진행한다." : "날짜 없는 기사."),
  };
  const r = await runCrawl(
    s,
    {
      fetcher,
      news: {
        search: async () => [
          item({ title: "무신사, '무진장 26 겨울 블프' 시작", link: "https://a.com/1", publisher: "a.com" }),
          item({ title: "무신사 '무진장 겨울 블프' 혜택은", link: "https://b.com/1", publisher: "b.com" }),
          item({ title: "무신사 '무진장 블프' 막바지", link: "https://c.com/1", publisher: "c.com" }),
        ],
      },
    },
    { today: TODAY, now: "t", history },
  );
  assert.deepEqual(r.confirmed, ["exp"]);
  assert.deepEqual(r.discovered, []); // 알려진 행사라 '새로 찾은 행사' 아님
  assert.equal(s.data.events.length, 1);
  assert.deepEqual([s.data.events[0].title, s.data.events[0].status], ["무진장 겨울", "confirmed"]);
  const res = s.data.sources[0].lastResult!;
  // "무진장 26 겨울 블프"는 정리하면 "무진장 겨울 블프"와 같고, "무진장 블프"가 합쳐진다
  assert.match(res, /행사 이름 1개 \(비슷한 이름 1개 합침\)/);
  assert.match(res, /무진장 겨울 3곳/);
});

test("새 행사 찾기 2단계: 2곳 이상 보도한 이름은 본문을 더 열어 날짜 합의를 찾는다 (이름당·실행당 상한)", async () => {
  // 1단계 본문 열람 상한(NEWS_MAX_ARTICLES)을 다른 이름 기사들이 먼저 다 쓴다
  const filler = Array.from({ length: NEWS_MAX_ARTICLES }, (_, i) =>
    item({ title: `G마켓 '테스트${i} 세일' 진행`, link: `https://f${i}.example/a`, publisher: `f${i}.example` }),
  );
  const target = Array.from({ length: 8 }, (_, i) =>
    item({ title: `G마켓, '끝장세일' 진행…최대 ${50 + i}%`, link: `https://k${i}.example/a`, publisher: `k${i}.example` }),
  );
  const opened: string[] = [];
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: async (url) => {
      opened.push(url);
      return url.includes("k")
        ? body("G마켓은 12월 1일부터 7일까지 '끝장세일'을 연다. 작년 끝장세일은 11월 1일부터 7일까지 진행됐다.")
        : body("날짜 없음.");
    },
  };
  const s = store([disc("gmarket", "G마켓 할인 행사")]);
  const r = await runCrawl(s, { fetcher, news: { search: async () => [...filler, ...target] } }, { today: TODAY, now: "t" });
  const followed = opened.filter((u) => u.includes("://k"));
  assert.equal(followed.length, 2); // 2곳이 같은 기간을 말하면 그만 연다
  assert.ok(followed.length <= DISCOVER_FOLLOW_PER_NAME);
  assert.deepEqual(r.discovered, [{ brandId: "gmarket", name: "끝장세일", start: "2026-12-01", end: "2026-12-07" }]);
  assert.match(s.data.sources[0].lastResult!, /날짜 없는 이름 1개 본문 추가 열람 2건 \(기간 찾음 2건\)/);
});

test("새 행사 찾기 2단계: 1곳만 보도한 이름은 더 열지 않는다", async () => {
  const opened: string[] = [];
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: async (u) => {
      opened.push(u);
      return body("날짜 없음.");
    },
  };
  const s = store([disc("gmarket", "G마켓 할인 행사")]);
  await runCrawl(
    s,
    { fetcher, news: { search: async () => [item({ title: "G마켓 '끝장세일' 진행", link: "https://a.com/1", publisher: "a.com" })] } },
    { today: TODAY, now: "t" },
  );
  assert.deepEqual(opened, ["https://a.com/1"]); // 1단계에서 한 번만
  assert.doesNotMatch(s.data.sources[0].lastResult!, /추가 열람/);
});

test("새 행사 찾기 2단계: 기사가 전부 Google 링크(robots 차단)면 '브랜드 + 이름'으로 다시 검색해 원문 기사를 연다", async () => {
  const google = Array.from({ length: 5 }, (_, i) =>
    item({ title: `G마켓, '끝장세일' 진행`, link: `https://news.google.com/rss/articles/x${i}`, publisher: `g${i}.example` }),
  );
  const original = [0, 1].map((i) =>
    item({ title: `G마켓 끝장세일 개막`, link: `https://o${i}.example/news/1`, publisher: `o${i}.example` }),
  );
  const queries: string[] = [];
  const opened: string[] = [];
  const fetcher: Fetcher = {
    allowed: async (u) => !u.includes("news.google.com"), // Google 뉴스는 robots.txt가 막음
    get: async (u) => {
      opened.push(u);
      return body("G마켓은 12월 1일부터 7일까지 '끝장세일'을 연다.");
    },
  };
  const news = {
    search: async (q: string) => {
      queries.push(q);
      return q === "G마켓 할인 행사" ? google : original;
    },
  };
  const s = store([disc("gmarket", "G마켓 할인 행사")]);
  const r = await runCrawl(s, { fetcher, news }, { today: TODAY, now: "t" });
  assert.deepEqual(queries, ["G마켓 할인 행사", "G마켓 끝장세일"]);
  assert.ok(opened.every((u) => !u.includes("news.google.com")));
  assert.deepEqual(r.discovered, [{ brandId: "gmarket", name: "끝장세일", start: "2026-12-01", end: "2026-12-07" }]);
  assert.match(s.data.sources[0].lastResult!, /이름 재검색 1회 \(원문 기사 2건 추가\) 본문 추가 열람 2건 \(기간 찾음 2건\)/);
});
