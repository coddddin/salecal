import assert from "node:assert/strict";
import { test } from "node:test";
import { BRAND_BY_ID, BRANDS } from "../../src/data/brands";
import { DEFAULT_SOURCES, DISCOVER_BRANDS } from "../../src/data/sources";
import type { SaleEvent, Source } from "../../src/data/types";
import { sourceKey, syncDefaults } from "../defaults";
import type { Fetcher } from "../fetch";
import { extractSaleNames, normalizeSaleName } from "../names";
import type { NewsItem, NewsSearch } from "../news";
import { aliasesOf, runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const G = ["G마켓", "지마켓", "Gmarket"];
const names = (text: string, aliases = G) => extractSaleNames(text, aliases).map((n) => n.name);

// [문장, 브랜드 이름들, 기대하는 행사 이름]
const CASES: [string, string[], string[]][] = [
  // 따옴표 + 세일 단어
  ["G마켓, 12월 '월첫세일' 진행…최대 50% 할인", G, ["월첫세일"]],
  ["G마켓, 12월 '월첫세일' 1일부터 3일까지", G, ["월첫세일"]],
  ["지마켓, “월첫세일”로 연말 장보기 부담 던다", G, ["월첫세일"]],
  ["G마켓 ‘2026 빅스마일데이’ 개최…역대 최대 규모", G, ["빅스마일데이"]],
  ["G마켓, 'G마켓 월첫세일' 1~3일 진행", G, ["월첫세일"]], // 앞의 브랜드명 제거
  ["Gmarket 「연말 결산 세일」 시작", G, ["연말 결산 세일"]], // 연말은 남김
  ["G마켓, '12월 블랙프라이데이' 연다", G, ["블랙프라이데이"]], // 월 낱말 제거
  ["컬리, '컬리푸드페스타' 개최", ["컬리", "마켓컬리"], ["컬리푸드페스타"]], // 붙어 있는 브랜드명은 이름의 일부
  ["SSG닷컴, <쓱데이> 연다", ["SSG닷컴", "SSG", "쓱닷컴"], ["쓱데이"]],
  ["11번가, 『그랜드 십일절』 열고 반값 특가", ["11번가"], ["그랜드 십일절"]],
  ["오늘의집 '집요한세일' 블랙프라이데이 오픈", ["오늘의집"], ["집요한세일"]],
  ["롯데백화점, 《겨울 정기 세일》 돌입", ["롯데백화점"], ["겨울 정기 세일"]],
  ["무신사, '무진장 겨울 블랙프라이데이' 진행", ["무신사"], ["무진장 겨울 블랙프라이데이"]],
  ["쿠팡 \"가전 쇼핑 대전\" 진행", ["쿠팡"], ["가전 쇼핑 대전"]],
  // 따옴표 + 동사 (세일 단어 없음)
  ["G마켓은 『메가 찬스』를 선보인다", G, ["메가 찬스"]],
  // 따옴표 없이 "<브랜드> <이름> <날짜·진행>"
  ["지마켓 월첫세일 1~3일", G, ["월첫세일"]],
  ["G마켓 12월 월첫세일 1일부터 3일까지", G, ["월첫세일"]],
  ["G마켓, 연말 결산 빅세일 진행", G, ["연말 결산 빅세일"]],
  ["에이블리 블랙프라이데이 내달 1일 시작", ["에이블리"], ["블랙프라이데이"]],
  // 아님
  ["G마켓, 'AI 쇼핑 비서' 출시", G, []],
  ["G마켓, '최대 50% 할인' 쿠폰 지급", G, []], // 할인율은 혜택 설명
  ["11번가 '세일' 진행", ["11번가"], []], // 흔한 말만
  ["G마켓 '특가' 이벤트", G, []],
  ["G마켓 \"고객 혜택을 늘리겠다\"고 말했다", G, []], // 인용한 말
  ["G마켓, 빅데이터 '데이터 랩' 오픈", G, []], // 서비스 오픈
  ["G마켓, '뷰티 전문관' 오픈", G, []],
  ["G마켓 '스마일클럽' 멤버십 개편", G, []], // 세일 단어도 동사도 없음
  ["G마켓 할인 쿠폰 1일 지급", G, []], // 따옴표 없는 흔한 말
  ["G마켓, '연말 감사 대축제 이벤트에 참여하는 모든 고객 대상 혜택'", G, []], // 20자 넘음
];

for (const [text, aliases, want] of CASES) {
  test(`행사 이름: ${text}`, () => {
    assert.deepEqual(names(text, aliases), want);
  });
}

test("행사 이름: 이름이 나온 문장을 함께 돌려준다", () => {
  const r = extractSaleNames("G마켓이 새 행사를 연다. 이번 '월첫세일'은 1일부터 3일까지다.\n다른 줄", G);
  assert.deepEqual(r, [{ name: "월첫세일", sentence: "이번 '월첫세일'은 1일부터 3일까지다." }]);
});

test("행사 이름 정리: 날짜 낱말·브랜드명·공백", () => {
  assert.equal(normalizeSaleName("  G마켓   2026년  월첫세일 ", G), "월첫세일");
  assert.equal(normalizeSaleName("12월 1~3일 월첫세일", G), "월첫세일");
  assert.equal(normalizeSaleName("지마켓", G), null);
  assert.equal(normalizeSaleName("메가 찬스", G), null); // 동사가 없으면 세일 단어로 끝나야 함
  assert.equal(normalizeSaleName("메가 찬스", G, { verb: true }), "메가 찬스");
});

test("브랜드 이름: 모든 브랜드에 aliases, discover 기본 감시는 브랜드당 하나", () => {
  for (const b of BRANDS) assert.ok(b.aliases?.length, b.id);
  assert.deepEqual(BRAND_BY_ID.gmarket.aliases, ["G마켓", "지마켓", "Gmarket"]);
  const disc = DEFAULT_SOURCES.filter((s) => s.kind === "discover");
  assert.equal(disc.length, DISCOVER_BRANDS.length);
  assert.equal(new Set(disc.map((s) => s.brandId)).size, disc.length);
  assert.equal(disc.find((s) => s.brandId === "gmarket")?.query, "G마켓 할인 행사");
  assert.ok(disc.every((s) => !s.eventName && !s.official && s.enabled));
  assert.equal(sourceKey(disc[0]), `source:discover|${disc[0].brandId}|${disc[0].query}`);
  assert.deepEqual(aliasesOf("unknown", "새가게 할인 행사"), ["새가게"]);
});

test("기본값 동기화: discover 감시 대상이 추가된다", async () => {
  const store = new MemoryStore({ sources: [], events: [], candidates: [], siteRequests: [], reports: {} });
  const r = await syncDefaults(store);
  assert.ok(r.added.includes("source:discover|gmarket|G마켓 할인 행사"));
});

// ── 새 행사 찾기 파이프라인 ──

const TODAY = "2026-11-28";
const gSrc: Source = { id: "g-disc", brandId: "gmarket", kind: "discover", url: "https://www.gmarket.co.kr", query: "G마켓 할인 행사", official: false, enabled: true };
const feed = (items: Partial<NewsItem>[]): NewsSearch => ({
  search: async (q) => {
    assert.equal(q, "G마켓 할인 행사");
    return items.map((i, k) => ({ title: "", description: "", link: `https://n${k}.example/a`, publisher: `p${k}.com`, date: "2026-11-27", ...i }));
  },
});
const okFetcher: Fetcher = { get: async () => "", allowed: async () => true };
const storeWith = (events: SaleEvent[] = [], sources: Source[] = [gSrc]) =>
  new MemoryStore({ sources: [...sources], events: [...events], candidates: [], siteRequests: [], reports: {} });
const ev = (p: Partial<SaleEvent>): SaleEvent => ({
  id: "e1",
  brandId: "gmarket",
  title: "x",
  start: "2026-12-01",
  end: "2026-12-03",
  status: "confirmed",
  sourceUrl: "https://n0.example/old",
  verifiedAt: "2026-11-01T00:00:00Z",
  origin: "auto",
  basis: "news",
  ...p,
});

test("새 행사 찾기: 언론 2곳 → 등록 + 이름 감시 뉴스 추가 + summary.discovered", async () => {
  const store = storeWith();
  const s = await runCrawl(
    store,
    {
      fetcher: okFetcher,
      news: feed([
        { title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", description: "최대 50% 할인", publisher: "a.com" },
        { title: "지마켓 '월첫세일' 1~3일 진행", publisher: "b.com" },
        { title: "G마켓, 'AI 쇼핑 비서' 출시", publisher: "c.com" },
        { title: "11번가 '연말 세일' 1~3일", publisher: "d.com" }, // 브랜드 언급 없음
        { title: "G마켓 '월첫세일' 1~3일", publisher: "msn.com" }, // 중계 사이트
      ]),
    },
    { today: TODAY, now: "2026-11-28T00:00:00Z" },
  );
  assert.equal(store.data.events.length, 1, JSON.stringify(store.data.events));
  const e = store.data.events[0];
  assert.deepEqual([e.title, e.start, e.end, e.status, e.origin, e.basis, e.evidenceDate], ["월첫세일", "2026-12-01", "2026-12-03", "confirmed", "auto", "news", "2026-11-27"]);
  assert.equal(e.discount, "최대 50%");
  assert.deepEqual(s.discovered, [{ brandId: "gmarket", name: "월첫세일", start: "2026-12-01", end: "2026-12-03" }]);
  const tracking = store.data.sources.find((x) => x.kind === "news");
  assert.deepEqual(
    tracking && [tracking.brandId, tracking.query, tracking.eventName, tracking.enabled, tracking.official],
    ["gmarket", "월첫세일", "월첫세일", true, false],
  );
  const src = store.data.sources.find((x) => x.id === "g-disc")!;
  assert.equal(src.lastResult, "기사 5건 (중계 사이트 1건 제외) → 브랜드 언급 3건 → 행사 이름 1개 (월첫세일 2곳) → 등록 1 · 대기 0 · 기존 일정 근거 0");

  // 다음 실행: 이미 등록된 일정 → 근거로만, 감시 뉴스도 다시 만들지 않음
  const s2 = await runCrawl(
    store,
    { fetcher: okFetcher, news: { search: async (q) => (q === "G마켓 할인 행사" ? (await feed([{ title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", publisher: "a.com" }, { title: "지마켓 '월첫세일' 1~3일 진행", publisher: "b.com" }]).search(q)) : []) } },
    { today: TODAY, now: "2026-11-28T09:00:00Z" },
  );
  assert.equal(store.data.events.filter((x) => !x.origin || x.origin === "auto").length, 1);
  assert.deepEqual(s2.discovered, []);
  assert.equal(store.data.sources.filter((x) => x.kind === "news").length, 1);
  assert.match(store.data.sources.find((x) => x.id === "g-disc")!.lastResult!, /기존 일정 근거 1$/);
});

test("새 행사 찾기: 1곳만 보도 → 승인 대기 '새 행사 발견 (언론 1곳)'", async () => {
  const store = storeWith();
  const s = await runCrawl(store, { fetcher: okFetcher, news: feed([{ title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", publisher: "a.com" }]) }, { today: TODAY, now: "t" });
  assert.equal(store.data.events.length, 0);
  assert.equal(s.candidates, 1);
  const c = store.data.candidates[0];
  assert.deepEqual([c.title, c.start, c.end, c.reason, c.brandId], ["월첫세일", "2026-12-01", "2026-12-03", "새 행사 발견 (언론 1곳)", "gmarket"]);
  assert.equal(store.data.sources.filter((x) => x.kind === "news").length, 0); // 감시 뉴스는 등록될 때만
  assert.match(store.data.sources[0].lastResult!, /→ 등록 0 · 대기 1 · 기존 일정 근거 0$/);
});

test("새 행사 찾기: 가까운 기존 일정과 이름이 다르면 바로 등록하지 않고 승인 대기 (기존 일정은 그대로)", async () => {
  const store = storeWith([ev({ id: "bsd", title: "빅스마일데이", start: "2026-11-30", end: "2026-12-05", origin: "manual" })]);
  const s = await runCrawl(
    store,
    {
      fetcher: okFetcher,
      news: feed([
        { title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", publisher: "a.com" },
        { title: "지마켓 '월첫세일' 1~3일 진행", publisher: "b.com" },
      ]),
    },
    { today: TODAY, now: "t" },
  );
  assert.equal(store.data.events.length, 1);
  assert.equal(store.data.events[0].title, "빅스마일데이"); // 건드리지 않음
  // 바로 옆에 열리는 별개 행사일 수 있으니 버리지 않고 승인 대기로 (기존 일정과 연결하지 않음 → 승인하면 새 일정)
  assert.deepEqual([s.created, s.discovered, s.candidates], [[], [], 1]);
  const c = store.data.candidates[0];
  assert.equal(c.title, "월첫세일");
  assert.equal(c.relatedEventId, undefined);
  assert.match(c.reason, /새 행사 발견 · 기존 '빅스마일데이'과 기간이 가까움/);
  assert.match(store.data.sources[0].lastResult!, /등록 0 · 대기 1 · 기존 일정 근거 1$/);
});

test("새 행사 찾기: 같은 이름의 예상 일정은 언론 2곳이면 확정", async () => {
  const store = storeWith([ev({ id: "exp", title: "월첫세일", status: "expected", origin: "pattern", start: "2026-12-01", end: "2026-12-04" })]);
  const s = await runCrawl(
    store,
    {
      fetcher: okFetcher,
      news: feed([
        { title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", publisher: "a.com" },
        { title: "지마켓 '월첫세일' 1~3일 진행", publisher: "b.com" },
      ]),
    },
    { today: TODAY, now: "t" },
  );
  assert.deepEqual(s.confirmed, ["exp"]);
  assert.deepEqual([store.data.events[0].status, store.data.events[0].end], ["confirmed", "2026-12-03"]);
  assert.equal(store.data.events.length, 1);
});

test("새 행사 찾기: 다른 브랜드 행사 이름·문장은 잡지 않음", async () => {
  const oy: Source = { id: "oy", brandId: "oliveyoung", kind: "news", url: "https://www.oliveyoung.co.kr", query: "올영세일", eventName: "올영세일", official: false, enabled: true };
  const store = storeWith([], [gSrc, oy]);
  await runCrawl(
    store,
    {
      fetcher: okFetcher,
      news: {
        search: async (q) =>
          q === "G마켓 할인 행사"
            ? [
                { title: "G마켓·올리브영 연말 대목…올리브영 '올영세일' 1~7일", description: "", link: "https://a.com/1", publisher: "a.com", date: "2026-11-27" },
                { title: "G마켓 vs 11번가, 11번가 '연말 십일절' 1~3일", description: "", link: "https://b.com/1", publisher: "b.com", date: "2026-11-27" },
              ]
            : [],
      },
    },
    { today: TODAY, now: "t" },
  );
  assert.equal(store.data.events.length, 0);
  assert.equal(store.data.candidates.length, 0);
});

test("새 행사 찾기: 제목에 날짜가 없으면 기사 본문에서 이름 주변 문장을 읽는다", async () => {
  const opened: string[] = [];
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: async (url) => {
      opened.push(url);
      return `<html><body><div id="articleBody">${"G마켓 소식입니다. ".repeat(20)} G마켓은 다음 달 1일부터 3일까지 '월첫세일'을 연다. 지난해 행사는 11월 5~7일이었다.</div></body></html>`;
    },
  };
  const store = storeWith();
  await runCrawl(
    store,
    {
      fetcher,
      news: feed([
        { title: "G마켓, 연말 '월첫세일' 진행", publisher: "a.com", link: "https://a.com/1" },
        { title: "지마켓 '월첫세일' 진행…최대 50%", publisher: "b.com", link: "https://b.com/1" },
      ]),
    },
    { today: TODAY, now: "t" },
  );
  assert.deepEqual(opened.sort(), ["https://a.com/1", "https://b.com/1"]);
  assert.deepEqual(
    store.data.events.map((e) => [e.title, e.start, e.end]),
    [["월첫세일", "2026-12-01", "2026-12-03"]],
  );
  assert.match(store.data.sources[0].lastResult!, /본문 2건 열람/);
});

test("반복 제안: 11월 1~3일, 12월 1~3일 월첫세일 → 꺼진 패턴 한 번만 제안", async () => {
  const nov = ev({ id: "nov", title: "월첫세일", start: "2026-11-01", end: "2026-11-03", sourceUrl: "https://a.com/nov" });
  const store = storeWith([nov]);
  const items = feed([
    { title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", publisher: "a.com", link: "https://a.com/dec" },
    { title: "지마켓 '월첫세일' 1~3일 진행", publisher: "b.com" },
  ]);
  const s1 = await runCrawl(store, { fetcher: okFetcher, news: items }, { today: TODAY, now: "t1" });
  assert.deepEqual(s1.suggestedPatterns, ["gmarket|월첫세일"]);
  assert.equal(store.data.patterns?.length, 1);
  const p = store.data.patterns![0];
  assert.deepEqual(
    [p.brandId, p.title, p.months, p.startDay, p.days, p.enabled, p.suggested, p.sourceUrl],
    ["gmarket", "월첫세일", [11, 12], 1, 3, false, true, "https://a.com/dec"],
  );
  assert.match(store.data.sources.find((x) => x.id === "g-disc")!.lastResult!, /반복 패턴 제안 월첫세일$/);
  // 꺼진 패턴은 예상 일정을 만들지 않음
  assert.equal(store.data.events.filter((e) => e.origin === "pattern").length, 0);

  // 관리자가 지워도 다시 제안하지 않음
  store.data.patterns = [];
  const s2 = await runCrawl(store, { fetcher: okFetcher, news: items }, { today: TODAY, now: "t2" });
  assert.deepEqual(s2.suggestedPatterns, []);
  assert.equal(store.data.patterns.length, 0);
});

test("반복 제안: 시작일이 멀면(1일 vs 15일) 제안하지 않음", async () => {
  const store = storeWith([ev({ id: "nov", title: "월첫세일", start: "2026-11-15", end: "2026-11-17" })]);
  const s = await runCrawl(
    store,
    {
      fetcher: okFetcher,
      news: feed([
        { title: "G마켓, 12월 '월첫세일' 1일부터 3일까지", publisher: "a.com" },
        { title: "지마켓 '월첫세일' 1~3일 진행", publisher: "b.com" },
      ]),
    },
    { today: TODAY, now: "t" },
  );
  // 11월 일정으로 이미 아는 이름이라 '새로 찾은 행사'에는 넣지 않지만 12월 회차는 등록
  assert.equal(s.created.length, 1);
  assert.deepEqual(s.discovered, []);
  assert.deepEqual(s.suggestedPatterns, []);
  assert.equal(store.data.patterns?.length ?? 0, 0);
});
