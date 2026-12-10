import assert from "node:assert/strict";
import { test } from "node:test";
import type { Source } from "../../src/data/types";
import type { Fetcher } from "../fetch";
import { runCrawl } from "../pipeline";
import { MemoryStore } from "../store";

const page = (id: string, url: string): Source => ({ id, brandId: "steam", kind: "page", url, official: true, enabled: true });
const store = (sources: Source[]) => new MemoryStore({ sources, events: [], candidates: [], siteRequests: [], reports: {} });
const noNews = { search: async () => [] };

test("수집 시간 제한: 멈춘 감시 대상은 '시간 초과'로 기록하고 다음 대상으로 넘어간다", async () => {
  const fetcher: Fetcher = {
    allowed: async () => true,
    get: (url) => (url.includes("hang") ? new Promise<string>(() => {}) : Promise.resolve("<html><body>공지 없음</body></html>")),
  };
  const s = store([page("a", "https://hang.example/"), page("b", "https://ok.example/")]);
  const lines: string[] = [];
  const r = await runCrawl(s, { fetcher, news: noNews }, { today: "2026-12-10", now: "t", sourceTimeoutMs: 50, log: (l) => lines.push(l) });
  assert.equal(r.sources.find((x) => x.id === "a")?.status, "timeout");
  assert.notEqual(r.sources.find((x) => x.id === "b")?.status, "timeout");
  assert.match(s.data.sources.find((x) => x.id === "a")!.lastError!, /시간 초과/);
  assert.equal(lines.length, 2);
});

test("수집 시간 제한: 전체 마감 시간이 지나면 남은 대상은 다음 실행으로 미룬다", async () => {
  const fetcher: Fetcher = { allowed: async () => true, get: async () => "<html><body>공지 없음</body></html>" };
  const s = store([page("a", "https://a.example/"), page("b", "https://b.example/")]);
  const r = await runCrawl(s, { fetcher, news: noNews }, { today: "2026-12-10", now: "t", deadlineMs: -1 });
  assert.deepEqual(
    r.sources.map((x) => x.status),
    ["skipped-time", "skipped-time"],
  );
});
