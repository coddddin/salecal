/**
 * 새 행사 찾기: 기사 본문을 열어도 기간을 못 찾던 문제 재현·회귀 테스트.
 * 문장은 국내 유통 보도자료·기사에서 흔한 모양으로 지어낸 것 (실제 기사 원문이 아님).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Source } from "../../src/data/types";
import { diagnoseNoRange, extractEndOnly, extractEvents, shortSample } from "../extract";
import type { Fetcher } from "../fetch";
import { articleSnippets } from "../html";
import { nameMatchers } from "../names";
import type { NewsItem, NewsSearch } from "../news";
import { diagText, DISCOVER_SAMPLE_CHARS, runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const TODAY = "2026-12-10";
const REF = "2026-12-08";
const ranges = (t: string, ref = REF) => extractEvents(t, TODAY, { refDate: ref, fallbackTitle: "행사" }).map((x) => [x.start, x.end]);

test("기간 표현: 기존에 읽던 것은 그대로", () => {
  assert.deepEqual(ranges("쿠팡은 12월 1일부터 15일까지 '메가뷰티쇼'를 진행한다."), [["2026-12-01", "2026-12-15"]]);
  assert.deepEqual(ranges("행사는 1일~15일 진행된다."), [["2026-12-01", "2026-12-15"]]);
  assert.deepEqual(ranges("행사 기간은 12.1~12.15다."), [["2026-12-01", "2026-12-15"]]);
  assert.deepEqual(ranges("오는 11일부터 17일까지 진행한다."), [["2026-12-11", "2026-12-17"]]);
  assert.deepEqual(ranges("12월 12일부터 2027년 1월 4일까지 진행한다."), [["2026-12-12", "2027-01-04"]]);
});

test("기간 표현: 새로 읽는 한국어 기간", () => {
  // 끝 날짜 앞의 "오는"
  assert.deepEqual(ranges("롯데백화점은 11일부터 오는 17일까지 겨울 정기세일을 진행한다."), [["2026-12-11", "2026-12-17"]]);
  assert.deepEqual(ranges("행사는 12월 1일부터 오는 15일까지 열린다."), [["2026-12-01", "2026-12-15"]]);
  // 끝 날짜가 "내달 N일"
  assert.deepEqual(ranges("오는 12일부터 내달 4일까지 진행한다."), [["2026-12-12", "2027-01-04"]]);
  assert.deepEqual(ranges("12월 26일부터 다음 달 4일까지 진행한다."), [["2026-12-26", "2027-01-04"]]);
  // 이미 시작해 진행 중인 행사 ("지난달 28일부터", "지난 1일부터 … 15일까지")
  assert.deepEqual(ranges("현대백화점은 지난달 28일부터 오는 14일까지 겨울 정기세일을 진행한다."), [["2026-11-28", "2026-12-14"]]);
  assert.deepEqual(ranges("롯데백화점은 지난 11월 28일부터 오는 14일까지 겨울 정기세일을 연다."), [["2026-11-28", "2026-12-14"]]);
  assert.deepEqual(ranges("쿠팡이 지난 1일부터 진행 중인 메가뷰티쇼는 15일까지 이어진다."), [["2026-12-01", "2026-12-15"]]);
  // 띄어 쓴 점 날짜 (제목 없는 줄은 아는 이름으로)
  assert.deepEqual(ranges("행사 기간: 12. 1 ~ 12. 15"), [["2026-12-01", "2026-12-15"]]);
  assert.deepEqual(ranges("12월1일~15일"), [["2026-12-01", "2026-12-15"]]);
});

test("기간 표현: 월 없는 '1일부터 15일까지'는 진행 중이면 기사 달 (12월 9일 기사가 1월로 읽히던 문제)", () => {
  assert.deepEqual(ranges("메가뷰티쇼는 1일부터 15일까지 진행된다.", "2026-12-09"), [["2026-12-01", "2026-12-15"]]);
  // 끝도 지났으면 다음 달 예고로 본다 (기존 동작)
  assert.deepEqual(ranges("올영세일 1일부터 7일까지 진행", "2026-11-28"), [["2026-12-01", "2026-12-07"]]);
});

test("기간 표현: 지난 행사는 여전히 버린다", () => {
  assert.deepEqual(ranges("지난달 1일부터 7일까지 열린 블랙프라이데이"), []);
  assert.deepEqual(ranges("작년 무진장은 12월 9일부터 20일까지 열렸다"), []);
  assert.deepEqual(ranges("지난 11월 1일부터 11일까지 진행된 십일절"), []);
});

test("종료일만 있는 문장: 기사 날짜를 시작으로, 종료일만 읽는다", () => {
  const e = (t: string, ref = REF) => extractEndOnly(t, ref).map((x) => [x.start, x.end]);
  assert.deepEqual(e("쿠팡은 오는 15일까지 '메가뷰티쇼'를 진행한다고 8일 밝혔다."), [[REF, "2026-12-15"]]);
  assert.deepEqual(e("롯데백화점이 21일까지 겨울 정기 세일을 진행한다."), [[REF, "2026-12-21"]]);
  assert.deepEqual(e("SSG닷컴은 이달 15일까지 '쓱데이'를 연다."), [[REF, "2026-12-15"]]);
  assert.deepEqual(e("롯데백화점은 다음 달 5일까지 겨울 정기세일을 진행한다."), [[REF, "2027-01-05"]]);
  assert.deepEqual(e("행사는 내년 1월 4일까지 이어진다."), [[REF, "2027-01-04"]]);
  assert.deepEqual(e("할인은 12.20까지 계속된다."), [[REF, "2026-12-20"]]);
  // 달 없는 날이 기사 날짜보다 앞이면 다음 달
  assert.deepEqual(e("행사는 오는 5일까지 진행된다.", "2026-12-20"), [["2026-12-20", "2027-01-05"]]);
  // 읽지 않는 것
  assert.deepEqual(e("이벤트 응모는 15일까지 받는다."), []); // 신청·응모 기한
  assert.deepEqual(e("지난해에는 15일까지 진행됐다."), []); // 지난 행사
  assert.deepEqual(e("행사는 1일부터 15일까지 진행된다."), []); // 온전한 기간 (extractEvents 몫)
  assert.deepEqual(e("15일까지 결과를 발표한다."), []); // 행사가 이어진다는 말이 없음
  assert.deepEqual(e("행사는 내년 3월 31일까지 진행된다."), []); // 60일 넘음
});

const page = (paras: string[]) => `<html><head><script>var nav="메뉴 쿠팡 홈 12.25 이벤트";</script></head><body>
<nav><a href="/">홈</a><a href="/e">12월 이벤트 1~31일</a></nav>
<div id="article-view-content-div">${paras.map((p) => `<p>${p}</p>`).join("")}<p>${"관련 상품 정보를 소개하는 문단입니다. ".repeat(6)}</p></div>
<footer>무단 전재 및 재배포 금지</footer></body></html>`;

test("본문 발췌: 첫 문장의 '8일 밝혔다' 때문에 다음 문장의 기간을 놓치던 문제", () => {
  const html = page([
    "쿠팡이 연말 뷰티 할인 행사 '메가 뷰티쇼'를 연다고 8일 밝혔다.",
    "이번 행사에는 500여 개 브랜드가 참여한다.",
    "행사는 오는 15일까지 진행된다.",
    "한편 다른 행사는 12월 20일부터 25일까지 열린다.",
  ]);
  const s = articleSnippets(html, ["메가뷰티쇼"]);
  assert.match(s, /오는 15일까지/);
  assert.doesNotMatch(s, /20일부터 25일까지/); // 날짜 문장에서 멈춤
  assert.doesNotMatch(s, /메뉴|이벤트 1~31일/); // 스크립트·메뉴는 안 들어감
  // 이름 문장에 날짜가 있으면 뒤 문장은 보지 않음 (예전처럼)
  const s2 = articleSnippets(page(["쿠팡이 메가뷰티쇼를 12월 1일부터 15일까지 연다.", "다른 행사는 20일부터 25일까지 열린다."]), ["메가뷰티쇼"]);
  assert.equal(s2, "쿠팡이 메가뷰티쇼를 12월 1일부터 15일까지 연다.");
});

test("본문 발췌: 앞 순서 본문 영역이 없으면 페이지 전체가 아니라 다음 영역을 본다 (메뉴·많이 본 뉴스가 섞이던 문제)", () => {
  // 예전: 첫 선택자([itemprop=articleBody])가 없으면 htmlToText가 페이지 전체를 돌려줘 그것을 본문으로 썼다
  const html = `<html><body><div class="most-read"><a>메가뷰티쇼 지난 시즌 1~7일 결산</a></div>
<div id="article-view-content-div"><p>쿠팡이 '메가뷰티쇼'를 연다고 8일 밝혔다. 행사는 오는 15일까지 진행된다.</p><p>${"본문 설명 문장입니다. ".repeat(15)}</p></div></body></html>`;
  const s = articleSnippets(html, ["메가뷰티쇼"]);
  assert.doesNotMatch(s, /결산/);
  assert.match(s, /오는 15일까지/);
  // 본문 영역을 하나도 못 찾으면 메뉴·머리말·꼬리말을 지우고 읽는다
  const bare = `<html><body><header><a>12월 이벤트 1~31일</a></header><nav><a>메가뷰티쇼 1~31일</a></nav>
<div class="x"><p>쿠팡이 '메가뷰티쇼'를 연다고 8일 밝혔다.</p><p>행사는 오는 15일까지 진행된다.</p></div><footer>메가뷰티쇼 1~31일</footer></body></html>`;
  const s2 = articleSnippets(bare, ["메가뷰티쇼"]);
  assert.doesNotMatch(s2, /1~31일/);
  assert.match(s2, /오는 15일까지/);
});

test("본문 발췌: '12. 1 ~ 12. 15'를 문장으로 쪼개지 않음", () => {
  const s = articleSnippets(page(["11번가 월간 십일절 기간은 12. 1 ~ 12. 15 이다. 다음 문장."]), ["월간 십일절"]);
  assert.deepEqual(extractEvents(s, TODAY, { refDate: REF, fallbackTitle: "x" }).map((x) => [x.start, x.end]), [["2026-12-01", "2026-12-15"]]);
});

test("본문 발췌: 브랜드가 붙은 이름은 본문에서 브랜드와 이름이 떨어져 있어도 찾는다", () => {
  const html = page(["롯데백화점은 지난달 28일부터 오는 14일까지 정기세일을 진행한다고 8일 밝혔다.", "현대백화점도 정기세일을 12월 1일부터 21일까지 연다."]);
  const m = nameMatchers(["롯데백화점 정기세일"], ["롯데백화점"]);
  assert.deepEqual(articleSnippets(html, ["롯데백화점 정기세일"]), ""); // 예전: 못 찾음
  const s = articleSnippets(html, m);
  assert.match(s, /오는 14일까지/);
  assert.doesNotMatch(s, /현대백화점/); // 다른 회사 문장은 안 섞임
  assert.deepEqual(extractEvents(s, TODAY, { refDate: REF, fallbackTitle: "x" }).map((x) => [x.start, x.end]), [["2026-11-28", "2026-12-14"]]);
});

test("진단: 기간을 못 읽은 이유", () => {
  assert.equal(diagnoseNoRange("").reason, "snippet 없음");
  assert.equal(diagnoseNoRange("쿠팡이 메가뷰티쇼를 연다고 8일 밝혔다.").reason, "날짜 없음"); // 보도 날짜는 날짜로 안 침
  assert.equal(diagnoseNoRange("지난해 메가뷰티쇼는 12월 1일부터 15일까지 열려 거래액이 늘었다.").reason, "과거 언급");
  const r = diagnoseNoRange("메가뷰티쇼는 12/1(월)~12/15(월) 진행");
  assert.equal(r.reason, "날짜 형식 모름");
  assert.ok(r.sample);
  const long = `${"가".repeat(100)} 행사는 12월 첫째 주부터 진행 ${"나".repeat(100)}`;
  const short = shortSample(long, 80);
  assert.equal(short.length, 80);
  assert.match(short, /12월/);
  assert.equal(diagText(new Map([["snippet 없음", 8], ["지난 기간", 2], ["날짜 없음", 3]])), " (본문 13건: snippet 없음 8 · 날짜 없음 3 · 지난 기간 2)");
  assert.equal(diagText(new Map()), "");
});

// ── 파이프라인: 제목에 날짜가 없어 본문을 여는 경우 ──

const gSrc: Source = { id: "g-disc", brandId: "gmarket", kind: "discover", url: "https://www.gmarket.co.kr", query: "G마켓 할인 행사", official: false, enabled: true };
const items = (list: Partial<NewsItem>[]): NewsSearch => ({
  search: async (q) =>
    q === "G마켓 할인 행사"
      ? list.map((i, k) => ({ title: "", description: "", link: `https://n${k}.example/a`, publisher: `p${k}.com`, date: REF, ...i }))
      : [],
});
const bodies = (pages: Record<string, string>): Fetcher => ({
  get: async (url) => {
    if (!(url in pages)) throw new Error("HTTP 404");
    return pages[url];
  },
  allowed: async () => true,
});
const storeWith = () => new MemoryStore({ sources: [{ ...gSrc }], events: [], candidates: [], siteRequests: [], reports: {} });

test("새 행사 찾기: 본문 다음 문장의 기간을 언론 2곳이 보도 → 등록", async () => {
  const store = storeWith();
  const s = await runCrawl(
    store,
    {
      fetcher: bodies({
        "https://n0.example/a": page(["G마켓이 연말 할인 행사 '끝장세일'을 연다고 8일 밝혔다.", "이번 행사는 오는 11일부터 20일까지 진행된다."]),
        "https://n1.example/a": page(["지마켓은 '끝장세일'을 진행한다고 8일 밝혔다.", "행사 기간은 12월 11일부터 20일까지다."]),
      }),
      news: items([
        { title: "G마켓, 연말 '끝장세일' 연다", publisher: "a.com" },
        { title: "지마켓 '끝장세일' 진행…최대 80% 할인", publisher: "b.com" },
      ]),
    },
    { today: TODAY, now: "2026-12-10T00:00:00Z" },
  );
  const e = store.data.events.find((x) => x.title === "끝장세일");
  assert.deepEqual(e && [e.start, e.end, e.status], ["2026-12-11", "2026-12-20", "confirmed"], JSON.stringify(store.data));
  assert.deepEqual(s.discovered, [{ brandId: "gmarket", name: "끝장세일", start: "2026-12-11", end: "2026-12-20" }]);
  assert.match(store.data.sources.find((x) => x.id === "g-disc")!.lastResult!, /\(본문 2건: 기간 찾음 2\)/);
  assert.equal(s.discoverSamples, undefined);
});

test("새 행사 찾기: 종료일만 보도 → 자동 등록하지 않고 승인 대기 (언론 2곳이어도)", async () => {
  const store = storeWith();
  const s = await runCrawl(
    store,
    {
      fetcher: bodies({
        "https://n0.example/a": page(["G마켓이 '끝장세일'을 오는 20일까지 진행한다고 8일 밝혔다."]),
        "https://n1.example/a": page(["지마켓은 '끝장세일'을 진행한다고 8일 밝혔다.", "행사는 20일까지 이어진다."]),
      }),
      news: items([
        { title: "G마켓, 연말 '끝장세일' 연다", publisher: "a.com" },
        { title: "지마켓 '끝장세일' 진행", publisher: "b.com" },
      ]),
    },
    { today: TODAY, now: "2026-12-10T00:00:00Z" },
  );
  assert.equal(store.data.events.filter((x) => x.origin === "auto").length, 0);
  assert.deepEqual(s.discovered, []);
  assert.equal(store.data.candidates.length, 1);
  const c = store.data.candidates[0];
  assert.deepEqual([c.title, c.start, c.end], ["끝장세일", REF, "2026-12-20"]);
  assert.match(c.reason, /종료일만 보도 \(12\/20까지, 시작일은 기사 날짜로 둠, 언론 2곳\)/);
  assert.match(store.data.sources.find((x) => x.id === "g-disc")!.lastResult!, /\(본문 2건: 종료일만 2\) .*→ 등록 0 · 대기 1/);
});

test("새 행사 찾기: 본문에서 못 찾은 이유를 집계로, 짧은 샘플은 브랜드당 2개까지 (실행 기록용)", async () => {
  const store = storeWith();
  const s = await runCrawl(
    store,
    {
      fetcher: bodies({
        "https://n0.example/a": page(["G마켓이 '끝장세일'을 연다고 8일 밝혔다.", "역대 최대 규모로 준비했다.", "많은 관심 바란다."]),
        "https://n1.example/a": page(["지마켓 '끝장세일'은 11월 1일부터 11일까지 진행한다."]),
        "https://n2.example/a": page([`G마켓은 '끝장세일'을 12월 11일 오전 10시 열어 20일 자정 종료한다 ${"그리고 다양한 혜택을 준비했다 ".repeat(5)}`]),
        "https://n3.example/a": page(["오늘 날씨는 맑다."]),
      }),
      news: items([
        { title: "G마켓, 연말 '끝장세일' 연다", publisher: "a.com" },
        { title: "지마켓 '끝장세일' 진행", publisher: "b.com" },
        { title: "G마켓 '끝장세일' 개최", publisher: "c.com" },
        { title: "G마켓 '끝장세일' 시작", publisher: "d.com" },
      ]),
    },
    { today: TODAY, now: "2026-12-10T00:00:00Z" },
  );
  const result = store.data.sources.find((x) => x.id === "g-disc")!.lastResult!;
  assert.match(result, /\(본문 4건: /);
  for (const r of ["날짜 없음 1", "지난 기간 1", "날짜 형식 모름 1", "snippet 없음 1"]) assert.ok(result.includes(r), result);
  assert.equal(store.data.events.length, 0);
  // 샘플: 브랜드당 최대 2개, 각 80자 이내, 고칠 단서가 되는 것 먼저
  const samples = s.discoverSamples ?? [];
  assert.equal(samples.length, 2, JSON.stringify(samples));
  assert.ok(samples.every((x) => x.brandId === "gmarket" && x.text.length <= DISCOVER_SAMPLE_CHARS));
  assert.deepEqual(samples.map((x) => x.reason), ["날짜 형식 모름", "날짜 없음"]);
  assert.match(samples[0].text, /12월 11일 오전 10시 열어 20일/);
});
