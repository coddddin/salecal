import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { httpFetcher, renderWithBrowser, type BrowserPage } from "../fetch";
import { resetHostClock, retryAfterMs, setSleep } from "../http";
import { bingNews, combineNews, describeStats, type NewsItem, type NewsSearch } from "../news";

const realFetch = globalThis.fetch;
let sleeps: number[] = [];
let calls: string[] = [];
let clock = 0;

/** 응답을 차례로 돌려주는 가짜 fetch. Error면 throw */
function stubFetch(seq: (Response | Error)[]) {
  let i = 0;
  globalThis.fetch = (async (url: string | URL | Request) => {
    calls.push(String(url));
    const r = seq[Math.min(i++, seq.length - 1)];
    if (r instanceof Error) throw r;
    return new Response(r.body === null ? null : await r.clone().text(), { status: r.status, headers: r.headers });
  }) as typeof fetch;
}
const html = (status = 200, headers: Record<string, string> = {}) =>
  new Response(status === 200 ? "<html>ok</html>" : "x", { status, headers: { "content-type": "text/html", ...headers } });

beforeEach(() => {
  sleeps = [];
  calls = [];
  clock = 0;
  resetHostClock();
  // 가짜 시계: sleep한 만큼 흐른다. 난수는 0 (지터 없음)
  setSleep(async (ms) => void (sleeps.push(ms), (clock += ms)), { random: () => 0, now: () => clock });
});
afterEach(() => {
  globalThis.fetch = realFetch;
  setSleep();
});

test("재시도: 503, 429 뒤 성공 (2초, 5초 대기)", async () => {
  stubFetch([html(503), html(429), html()]);
  assert.equal(await httpFetcher.get("http://8.8.8.8/a"), "<html>ok</html>");
  assert.equal(calls.length, 3);
  assert.deepEqual(sleeps, [2000, 5000]);
});

test("재시도: 2번 뒤에도 403이면 HTTP 403으로 실패", async () => {
  stubFetch([html(403)]);
  await assert.rejects(httpFetcher.get("http://8.8.8.8/b"), /HTTP 403/);
  assert.equal(calls.length, 3);
});

test("재시도: 네트워크 오류도 재시도하고, 계속되면 오류를 던진다", async () => {
  stubFetch([new Error("ECONNRESET"), html()]);
  assert.equal(await httpFetcher.get("http://8.8.8.8/c"), "<html>ok</html>");
  assert.equal(calls.length, 2);
  stubFetch([new Error("timeout")]);
  calls = [];
  await assert.rejects(httpFetcher.get("http://8.8.8.8/d"), /timeout/);
  assert.equal(calls.length, 3);
});

test("재시도: 404·410은 다시 시도하지 않는다", async () => {
  for (const code of [404, 410]) {
    calls = [];
    sleeps = [];
    stubFetch([html(code)]);
    await assert.rejects(httpFetcher.get(`http://1.1.${code % 256}.1/x`), new RegExp(`HTTP ${code}`));
    assert.equal(calls.length, 1);
    assert.deepEqual(sleeps, []);
  }
});

test("지터: 대기에 0~1초가 더해진다", async () => {
  setSleep(async (ms) => void (sleeps.push(ms), (clock += ms)), { random: () => 0.5, now: () => clock });
  stubFetch([html(500), html()]);
  await httpFetcher.get("http://8.8.8.8/e");
  assert.deepEqual(sleeps, [2500]);
});

test("Retry-After: 초 단위를 따르고 15초로 제한", async () => {
  assert.equal(retryAfterMs(new Response(null, { headers: { "retry-after": "7" } })), 7000);
  assert.equal(retryAfterMs(new Response(null, { headers: { "retry-after": "120" } })), 15000);
  assert.equal(retryAfterMs(new Response(null, { headers: { "retry-after": "soon" } })), undefined);
  stubFetch([html(429, { "retry-after": "120" }), html(429, { "retry-after": "3" }), html()]);
  await httpFetcher.get("http://8.8.8.8/f");
  assert.deepEqual(sleeps, [15000, 3000]);
});

test("호스트 간격: 같은 호스트는 1.5초 띄우고, 다른 호스트는 바로", async () => {
  stubFetch([html()]);
  await httpFetcher.get("http://8.8.8.8/1");
  assert.deepEqual(sleeps, []);
  await httpFetcher.get("http://8.8.8.8/2");
  assert.deepEqual(sleeps, [1500]);
  await httpFetcher.get("http://8.8.4.4/1");
  assert.deepEqual(sleeps, [1500]);
  clock += 5000; // 충분히 지났으면 기다리지 않는다
  await httpFetcher.get("http://8.8.8.8/3");
  assert.deepEqual(sleeps, [1500]);
});

test("뉴스 검색원: 429 뒤 재시도로 성공, 끝내 실패하면 'Bing HTTP 429'", async () => {
  const rss = `<rss><channel><item><title>무진장 세일</title><link>https://www.bing.com/news/apiclick.aspx?url=https%3A%2F%2Fa.com%2F1</link><description>d</description><pubDate>Mon, 30 Nov 2026 01:00:00 GMT</pubDate></item></channel></rss>`;
  stubFetch([html(429), new Response(rss, { status: 200 })]);
  assert.equal((await bingNews.search("무진장")).length, 1);
  assert.equal(calls.length, 2);
  stubFetch([html(429)]);
  await assert.rejects(bingNews.search("x"), /^Error: Bing HTTP 429$/);
});

const item = (title: string, publisher: string): NewsItem => ({ title, description: "", link: `https://${publisher}/${title}`, publisher, date: "2026-12-01" });
const fake = (name: string, fn: (q: string) => NewsItem[] | Error): NewsSearch & { n: number } => {
  const s = {
    name,
    n: 0,
    async search(q: string) {
      s.n++;
      const r = fn(q);
      if (r instanceof Error) throw r;
      return r;
    },
  };
  return s;
};

test("combineNews: 검색원 하나가 실패해도 건수·실패 사유를 알려준다", async () => {
  const g = fake("Google", () => [item("a", "x.com"), item("b", "y.com")]);
  const b = fake("Bing", () => new Error("Bing HTTP 429"));
  const r = await combineNews([g, b]).searchDetailed!("q");
  assert.equal(r.items.length, 2);
  assert.deepEqual(r.stats, [
    { name: "Google", count: 2 },
    { name: "Bing", count: 0, error: "Bing HTTP 429" },
  ]);
  assert.equal(describeStats(r.stats), "Google 2, 실패: Bing HTTP 429");
  assert.equal(describeStats([{ name: "Google", count: 50 }, { name: "Bing", count: 11 }]), "Google 50·Bing 11");
});

test("combineNews: 모두 실패하면 던지고, 실패는 캐시하지 않는다", async () => {
  const g = fake("Google", () => new Error("Google HTTP 503"));
  const c = combineNews([g]);
  await assert.rejects(c.search("q"), /503/);
  await assert.rejects(c.search("q"), /503/);
  assert.equal(g.n, 2);
});

test("combineNews: 같은 검색어는 한 번만 요청 (동시 호출 포함)", async () => {
  const g = fake("Google", () => [item("a", "x.com")]);
  const b = fake("Bing", () => [item("a", "x.com"), item("c", "z.com")]);
  const c = combineNews([g, b]);
  const [r1, r2] = await Promise.all([c.search("무진장"), c.search("무진장")]);
  await c.search("무진장");
  assert.equal(g.n, 1);
  assert.equal(b.n, 1);
  assert.equal(r1.length, 2); // 같은 기사 중복 제거
  assert.equal(r2.length, 2);
  await c.search("다른 검색어");
  assert.equal(g.n, 2);
});

/** 가짜 브라우저 */
function fakeBrowser(statuses: number[], text: string) {
  const gotos: string[] = [];
  const page: BrowserPage = {
    async goto(url) {
      gotos.push(url);
      const s = statuses[Math.min(gotos.length - 1, statuses.length - 1)];
      return { status: () => s };
    },
    content: async () => "<html>본문</html>",
    innerText: async () => text,
  };
  let closed = false;
  return { gotos, launch: async () => ({ page, close: async () => void (closed = true) }), closed: () => closed };
}

test("브라우저: 403이면 백오프 후 한 번 더, 성공하면 본문 반환", async () => {
  const b = fakeBrowser([403, 200], "가".repeat(300));
  assert.equal(await renderWithBrowser("http://8.8.8.8/p", b.launch), "<html>본문</html>");
  assert.equal(b.gotos.length, 2);
  assert.ok(sleeps.includes(2000));
  assert.ok(b.closed());
});

test("브라우저: 계속 403이면 HTTP 403 (총 2회만)", async () => {
  const b = fakeBrowser([403], "가".repeat(300));
  await assert.rejects(renderWithBrowser("http://8.8.8.8/q", b.launch), /HTTP 403/);
  assert.equal(b.gotos.length, 2);
});

test("브라우저: 본문 글자가 200자 미만이면 오류", async () => {
  const b = fakeBrowser([200], "짧은 페이지");
  await assert.rejects(renderWithBrowser("http://8.8.8.8/r", b.launch), /내용이 거의 없음 \(차단 가능성\)/);
  assert.ok(b.closed());
});
