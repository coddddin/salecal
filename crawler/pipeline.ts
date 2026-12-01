import { createHash } from "node:crypto";
import type { SaleEvent, Source } from "../src/data/types";
import { classify } from "./classify";
import { extractEvents } from "./extract";
import type { Fetcher } from "./fetch";
import { findEventLinks, htmlToText } from "./html";
import type { Store } from "./store";

export const HIDE_AT_REPORTS = 3;

export interface RunSummary {
  at: string;
  sources: { id: string; status: string; found?: number }[];
  created: string[];
  confirmed: string[];
  candidates: number;
  hidden: string[];
  siteRequests: { id: string; status: string }[];
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);

export async function runCrawl(store: Store, fetcher: Fetcher, opts: { today: string; now: string; force?: boolean }): Promise<RunSummary> {
  const { today, now } = opts;
  const summary: RunSummary = { at: now, sources: [], created: [], confirmed: [], candidates: 0, hidden: [], siteRequests: [] };
  const events: SaleEvent[] = await store.events();

  // 1) 감시 사이트 확인
  for (const src of await store.sources()) {
    const res = await checkSource(src);
    summary.sources.push({ id: src.id, ...res });
  }

  // 2) 신고 집계 → 숨김
  const counts = await store.reportCounts();
  for (const e of events) {
    const n = counts[e.id] ?? 0;
    const hide = n >= HIDE_AT_REPORTS;
    const wasHidden = Boolean(e.hidden);
    if ((e.reportCount ?? 0) !== n || wasHidden !== hide) {
      await store.updateEvent(e.id, { reportCount: n, hidden: hide });
      if (hide && !wasHidden) summary.hidden.push(e.id);
    }
  }

  // 3) 사이트 요청 시험 수집
  for (const req of await store.pendingSiteRequests()) {
    const status = await testSiteRequest(req.id, req.url);
    summary.siteRequests.push({ id: req.id, status });
  }

  return summary;

  async function checkSource(src: Source): Promise<{ status: string; found?: number }> {
    try {
      if (!(await fetcher.allowed(src.url))) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "robots.txt가 수집을 막음" });
        return { status: "robots-blocked" };
      }
      const text = htmlToText(await fetcher.get(src.url), src.selector);
      const hash = sha(text);
      if (!opts.force && hash === src.lastHash) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "" });
        return { status: "unchanged" };
      }
      const found = extractEvents(text, today);
      for (const x of found) {
        const d = classify(x, { brandId: src.brandId, official: src.official, today, existing: events });
        if (d.kind === "create") {
          const e: Omit<SaleEvent, "id"> = {
            brandId: src.brandId,
            title: x.title,
            start: x.start,
            end: x.end,
            status: "confirmed",
            sourceUrl: src.url,
            verifiedAt: now,
            origin: "auto",
            summary: x.snippet.slice(0, 120),
          };
          const id = await store.createEvent(e);
          events.push({ ...e, id });
          summary.created.push(id);
        } else if (d.kind === "confirm") {
          const patch = { status: "confirmed" as const, start: x.start, end: x.end, sourceUrl: src.url, verifiedAt: now, sample: false };
          await store.updateEvent(d.eventId, patch);
          Object.assign(events.find((e) => e.id === d.eventId)!, patch);
          summary.confirmed.push(d.eventId);
        } else if (d.kind === "touch") {
          await store.updateEvent(d.eventId, { verifiedAt: now });
        } else if (d.kind === "candidate") {
          const added = await store.addCandidate({
            id: sha(`${src.brandId}|${x.start}|${x.end}|${x.title}`),
            sourceId: src.id,
            sourceUrl: src.url,
            brandId: src.brandId,
            title: x.title,
            start: x.start,
            end: x.end,
            snippet: x.snippet,
            reason: d.reason,
            ...(d.relatedEventId ? { relatedEventId: d.relatedEventId } : {}),
            status: "pending",
            createdAt: now,
          });
          if (added) summary.candidates++;
        }
      }
      await store.updateSource(src.id, { lastCheckedAt: now, lastChangedAt: now, lastHash: hash, lastError: "" });
      return { status: "changed", found: found.length };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await store.updateSource(src.id, { lastCheckedAt: now, lastError: msg.slice(0, 200) });
      return { status: `error: ${msg.slice(0, 80)}` };
    }
  }

  async function testSiteRequest(id: string, url: string): Promise<string> {
    try {
      const robotsAllowed = await fetcher.allowed(url);
      if (!robotsAllowed) {
        await store.updateSiteRequest(id, { status: "failed", test: { at: now, robotsAllowed, pages: [], error: "robots.txt가 수집을 막음" } });
        return "failed";
      }
      const home = await fetcher.get(url);
      const urls = [url, ...findEventLinks(home, url)];
      const pages: { url: string; found: number; sample?: string }[] = [];
      for (const u of urls) {
        if (u !== url && !(await fetcher.allowed(u))) continue;
        try {
          const html = u === url ? home : await fetcher.get(u);
          const found = extractEvents(htmlToText(html), today).filter((x) => x.end >= today);
          pages.push({ url: u, found: found.length, ...(found[0] ? { sample: `${found[0].title} (${found[0].start}~${found[0].end})` } : {}) });
        } catch {
          pages.push({ url: u, found: 0 });
        }
      }
      const status = pages.some((p) => p.found > 0) ? "ready" : "failed";
      await store.updateSiteRequest(id, {
        status,
        test: { at: now, robotsAllowed, pages, ...(status === "failed" ? { error: "일정을 찾지 못함" } : {}) },
      });
      return status;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await store.updateSiteRequest(id, { status: "failed", test: { at: now, robotsAllowed: true, pages: [], error: msg.slice(0, 200) } });
      return "failed";
    }
  }
}
