import { createHash } from "node:crypto";
import type { SaleEvent, Source } from "../src/data/types";
import { addDays, diffDays } from "../src/lib/dates";
import { classify, type Decision } from "./classify";
import { extractDiscount } from "./discount";
import { extractEvents, type Extracted } from "./extract";
import type { Fetcher } from "./fetch";
import { articleSnippets, countLinks, findEventLinks, findLinksByText, htmlToText, publishedDate } from "./html";
import { parseFeed, type NewsItem } from "./news";
import { describeStats, type NewsSearch } from "./news";
import { predictEvents } from "./patterns";
import type { Store } from "./store";

export const HIDE_AT_REPORTS = 3;
/** 이 일 수보다 오래된 기사는 쓰지 않는다 (날짜만 바꾼 재탕 기사 방지) */
export const NEWS_MAX_AGE_DAYS = 30;
/** 서로 다른 언론사가 이만큼 같은 날짜를 보도하면 자동 등록 */
export const NEWS_MIN_PUBLISHERS = 2;
/** 제목에 날짜가 없을 때 본문을 열어 보는 기사 수 (감시 대상 1개당) */
export const NEWS_MAX_ARTICLES = 15;
/** 그중 브라우저로 여는 Google 뉴스 링크 수 (느려서 따로 제한) */
export const NEWS_MAX_RENDERED = 5;
/** 뉴스룸 목록에서 열어 보는 글 수 (감시 대상 1개당) */
export const FOLLOW_MAX_LINKS = 8;

/**
 * 다른 언론사 기사를 그대로 옮겨 싣는 포털·중계 사이트. 독립된 언론사로 세지 않는다
 * (예: msn.com이 이데일리 기사를 다시 실으면 같은 보도가 2곳으로 부풀려짐). 하위 도메인 포함.
 */
export const AGGREGATOR_DOMAINS = [
  "msn.com",
  "news.naver.com",
  "n.news.naver.com",
  "v.daum.net",
  "news.daum.net",
  "news.nate.com",
  "zum.com",
  "news.zum.com",
  "yahoo.com",
  "bing.com",
  "google.com",
] as const;

/** 언론사 도메인이 포털·중계 사이트인지 (하위 도메인 포함) */
export function isAggregator(publisher: string): boolean {
  const h = publisher.trim().toLowerCase().replace(/^www\./, "");
  return AGGREGATOR_DOMAINS.some((d) => h === d || h.endsWith(`.${d}`));
}

/**
 * 일정의 근거. 예전 일정은 basis가 없으므로, 자동 등록 + 요약이 "[언론사, …] 기사 제목" 형식이면 뉴스 근거로 본다.
 */
export function basisOf(e: SaleEvent): SaleEvent["basis"] {
  if (e.basis) return e.basis;
  if (e.origin !== "auto") return undefined;
  return e.summary?.startsWith("[") ? "news" : "page";
}

/** 뉴스 합의로 자동 등록된 일정 (스스로 고치거나 숨길 수 있는 대상) */
export const isNewsBased = (e: SaleEvent) => e.origin === "auto" && basisOf(e) === "news";

/** follow 소스의 목록 주소. url의 {q}는 검색어(encodeURIComponent)로 바꾼다 (예: https://news.coupang.com/?s={q}) */
export function listUrlOf(src: Pick<Source, "url" | "query" | "follow">): string {
  return src.follow && src.query ? src.url.split("{q}").join(encodeURIComponent(src.query.trim())) : src.url;
}

export interface RunSummary {
  at: string;
  sources: { id: string; status: string; found?: number }[];
  created: string[];
  confirmed: string[];
  /** 뉴스 근거 일정 중 보도 합의에 맞춰 날짜를 고친 것 */
  corrected: string[];
  predicted: string[];
  candidates: number;
  hidden: string[];
  siteRequests: { id: string; status: string }[];
}

export interface Deps {
  fetcher: Fetcher;
  news: NewsSearch;
}

/** 이 일 수 이내로 시작·종료일이 다른 보도는 같은 행사로 본다 (예: 11/29~12/7 와 11/30~12/6) */
export const NEAR_RANGE_DAYS = 2;
/** 뉴스 근거가 이 횟수만큼 연속으로 안 보이면 숨긴다 (하루 2번 실행 → 약 1.5일) */
export const UNSUPPORTED_RUNS_TO_HIDE = 3;

type NewsGroup = RangeGroup<{ item: NewsItem; src: Source }>;

interface RangeGroup<T> {
  start: string;
  end: string;
  publishers: Set<string>;
  first: T;
  /** 이 기간을 보도한 가장 최근 기사 날짜 (YYYY-MM-DD) */
  latest?: string;
  /** 이 기간을 뒷받침한 기사들에서 읽은 할인 정보 (기사마다 하나, 비어 있으면 생략) */
  discounts?: string[];
}

/** 가장 많이 나온 값 (동률이면 먼저 나온 것). 없으면 undefined */
export function mostFrequent(values: string[] | undefined): string | undefined {
  const counts = new Map<string, number>();
  for (const v of values ?? []) if (v) counts.set(v, (counts.get(v) ?? 0) + 1);
  let best: string | undefined;
  let bestN = 0;
  for (const [v, n] of counts) {
    if (n > bestN) {
      best = v;
      bestN = n;
    }
  }
  return best;
}

/** 일정에 할인 정보를 써도 되는지: 비어 있거나 수집기가 넣은 값(origin auto)일 때만. 관리자가 입력한 값은 건드리지 않는다 */
const canSetDiscount = (e: Pick<SaleEvent, "origin" | "discount">) => !e.discount || e.origin === "auto";

/**
 * 근사 합의: 날짜가 조금씩 다른 보도를 하나로 묶고, 묶음 안에서 가장 많이 보도된 정확한 기간을 대표로 쓴다.
 * 언론사 수가 많은 묶음부터 정렬.
 */
export function clusterRanges<T>(groups: RangeGroup<T>[]): RangeGroup<T>[] {
  const sorted = [...groups].sort((a, b) => b.publishers.size - a.publishers.size || a.start.localeCompare(b.start));
  const clusters: { members: RangeGroup<T>[] }[] = [];
  for (const g of sorted) {
    const near = (x: RangeGroup<T>) => Math.abs(diffDays(x.start, g.start)) <= NEAR_RANGE_DAYS && Math.abs(diffDays(x.end, g.end)) <= NEAR_RANGE_DAYS;
    const c = clusters.find((c) => near(c.members[0]));
    if (c) c.members.push(g);
    else clusters.push({ members: [g] });
  }
  return clusters
    .map(({ members }) => {
      const rep = members[0]; // 가장 많이 보도된 정확한 기간
      const publishers = new Set(members.flatMap((m) => [...m.publishers]));
      const latest = members.map((m) => m.latest ?? "").reduce((a, b) => (b > a ? b : a), "") || undefined;
      const discounts = members.flatMap((m) => m.discounts ?? []);
      return { start: rep.start, end: rep.end, publishers, first: rep.first, ...(latest ? { latest } : {}), ...(discounts.length ? { discounts } : {}) };
    })
    .sort((a, b) => b.publishers.size - a.publishers.size || a.start.localeCompare(b.start));
}

/**
 * 기사 여는 방법: 원문 링크는 그냥 열고, Google 뉴스 링크는 스크립트로 원문에 넘겨주므로 브라우저로 연다.
 * (Bing이 빈 결과를 주는 실행에도 본문을 읽을 수 있게)
 */
export function articleOpenMode(link: string): "plain" | "render" | null {
  try {
    const h = new URL(link).hostname;
    if (h === "news.google.com") return "render";
    if (h.endsWith("news.naver.com")) return null;
    return "plain";
  } catch {
    return null;
  }
}

const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
/** 뉴스·RSS 감시 대상의 행사명 (같은 행사명끼리 증거를 합친다) */
const eventNameOf = (src: Source) => src.eventName?.trim() || src.query?.trim() || "";
const near = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  Math.abs(diffDays(a.start, b.start)) <= NEAR_RANGE_DAYS && Math.abs(diffDays(a.end, b.end)) <= NEAR_RANGE_DAYS;

export async function runCrawl(store: Store, deps: Deps, opts: { today: string; now: string; force?: boolean }): Promise<RunSummary> {
  const { today, now } = opts;
  const summary: RunSummary = { at: now, sources: [], created: [], confirmed: [], corrected: [], predicted: [], candidates: 0, hidden: [], siteRequests: [] };
  const events: SaleEvent[] = await store.events();
  /** pool = 브랜드 + 행사명. 같은 브랜드라도 행사가 다르면 따로 판정 (컬리푸드페스타 ≠ 컬리뷰티페스타) */
  const evidence: { src: Source; pool: string; groups: NewsGroup[]; stats: string; matched: number }[] = [];

  // 1) 감시 대상 확인 (공지 페이지, 뉴스 검색)
  for (const src of await store.sources()) {
    const res = src.kind === "news" || src.kind === "rss" ? await collectNews(src) : await checkPage(src);
    summary.sources.push({ id: src.id, ...res });
  }
  await decideNews();

  // 2) 반복 패턴·작년 일정으로 예상 일정 채우기 (수집 결과를 반영한 뒤에)
  for (const e of predictEvents(await store.patterns(), events, today, now)) {
    const id = await store.createEvent(e);
    events.push({ ...e, id });
    summary.predicted.push(id);
  }

  // 3) 신고 집계 → 숨김. 다른 이유(취소, 근거 사라짐 등)로 숨긴 일정은 신고 수와 상관없이 그대로 둔다
  const counts = await store.reportCounts();
  for (const e of events) {
    const n = counts[e.id] ?? 0;
    const hiddenOtherwise = e.hidden && e.hiddenReason !== undefined && e.hiddenReason !== "reports";
    const patch: Partial<SaleEvent> = {};
    if ((e.reportCount ?? 0) !== n) patch.reportCount = n;
    if (!hiddenOtherwise) {
      const hide = n >= HIDE_AT_REPORTS;
      if (Boolean(e.hidden) !== hide) {
        patch.hidden = hide;
        patch.hiddenReason = "reports";
        if (hide) summary.hidden.push(e.id);
      }
    }
    if (Object.keys(patch).length) {
      await store.updateEvent(e.id, patch);
      Object.assign(e, patch);
    }
  }

  // 4) 사이트 요청: 투표 집계 + 새 요청 시험 수집
  const votes = await store.voteCounts();
  for (const r of await store.allSiteRequests()) {
    const n = votes[r.id] ?? 0;
    if (r.votes !== n) await store.updateSiteRequest(r.id, { votes: n });
  }
  for (const req of await store.pendingSiteRequests()) {
    const status = await testSiteRequest(req.id, req.url);
    summary.siteRequests.push({ id: req.id, status });
  }

  return summary;

  /** 추출 결과 하나를 분류대로 반영 */
  async function apply(
    x: Extracted,
    d: Decision,
    src: Source,
    sourceUrl: string,
    basis: "news" | "page",
    evidenceDate?: string,
  ): Promise<Decision["kind"]> {
    const dated = basis === "news" && evidenceDate ? { evidenceDate } : {};
    const disc = x.discount ? { discount: x.discount } : {};
    if (d.kind === "create") {
      const e: Omit<SaleEvent, "id"> = {
        brandId: src.brandId,
        title: x.title,
        start: x.start,
        end: x.end,
        status: "confirmed",
        sourceUrl,
        verifiedAt: now,
        origin: "auto",
        summary: x.snippet.slice(0, 120),
        basis,
        ...dated,
        ...disc,
      };
      const id = await store.createEvent(e);
      events.push({ ...e, id });
      summary.created.push(id);
    } else if (d.kind === "confirm") {
      const target = events.find((e) => e.id === d.eventId)!;
      const patch: Partial<SaleEvent> = {
        status: "confirmed",
        start: x.start,
        end: x.end,
        sourceUrl,
        verifiedAt: now,
        sample: false,
        basis,
        ...dated,
        ...(x.discount && canSetDiscount(target) ? disc : {}),
      };
      await store.updateEvent(d.eventId, patch);
      Object.assign(target, patch);
      summary.confirmed.push(d.eventId);
    } else if (d.kind === "touch") {
      const e = events.find((ev) => ev.id === d.eventId)!;
      // 공식 페이지 확인은 근거를 "page"로 올리고, 뉴스 확인은 기존 근거를 지키며 기사 날짜만 갱신
      const patch: Partial<SaleEvent> =
        basis === "page" ? { verifiedAt: now, ...(src.official ? { basis } : {}) } : { verifiedAt: now, basis: basisOf(e) ?? "news", ...dated };
      if (x.discount && canSetDiscount(e) && e.discount !== x.discount) patch.discount = x.discount;
      await store.updateEvent(d.eventId, patch);
      Object.assign(e, patch);
    } else if (d.kind === "candidate") {
      const added = await store.addCandidate({
        id: sha(`${src.brandId}|${x.start}|${x.end}|${x.title}`),
        sourceId: src.id,
        sourceUrl,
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
    return d.kind;
  }

  /** 취소·연기 표시된 일정: 자동/예상으로 들어간 같은 기간 일정을 숨긴다 (관리자가 직접 넣은 건 건드리지 않음) */
  async function hideCancelled(x: Extracted, brandId: string): Promise<number> {
    let n = 0;
    for (const e of events) {
      if (e.brandId !== brandId || e.hidden || e.origin === "manual" || !e.origin) continue;
      const sameDates = e.start === x.start && e.end === x.end;
      const sameTitle = norm(e.title.replace(/(cancel+ed|postponed|취소|연기)/gi, "")) === norm(x.title);
      if (sameDates || (sameTitle && e.start <= x.end && e.end >= x.start)) {
        await store.updateEvent(e.id, { hidden: true, hiddenReason: "cancelled" });
        e.hidden = true;
        e.hiddenReason = "cancelled";
        summary.hidden.push(e.id);
        n++;
      }
    }
    return n;
  }

  /** 결과 요약 문자열 ("등록 1 · 확정 0 · 대기 2") */
  function tally(kinds: Decision["kind"][], cancelled = 0, extra: string[] = []) {
    const c = (k: Decision["kind"]) => kinds.filter((x) => x === k).length;
    const parts = [`등록 ${c("create")}`, `확정 ${c("confirm")}`, `대기 ${c("candidate")}`];
    if (c("touch")) parts.push(`유지 ${c("touch")}`);
    if (c("skip")) parts.push(`제외 ${c("skip")}`);
    if (cancelled) parts.push(`취소 처리 ${cancelled}`);
    parts.push(...extra);
    return parts.join(" · ");
  }

  async function fail(src: Source, err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    await store.updateSource(src.id, { lastCheckedAt: now, lastError: msg.slice(0, 200) });
    return { status: `error: ${msg.slice(0, 80)}` };
  }

  async function checkPage(src: Source): Promise<{ status: string; found?: number }> {
    try {
      const listUrl = listUrlOf(src);
      if (!(await deps.fetcher.allowed(listUrl))) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "robots.txt가 수집을 막음" });
        return { status: "robots-blocked" };
      }
      let html: string;
      try {
        html = await deps.fetcher.get(listUrl, { render: src.render });
      } catch (err) {
        if (src.follow && err instanceof Error && err.message === "HTTP 403") {
          throw new Error("HTTP 403 (봇 차단 가능성: '브라우저로 열기'를 켜 보세요)");
        }
        throw err;
      }
      const text = htmlToText(html, src.selector);
      const hash = sha(text);
      if (!opts.force && hash === src.lastHash) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "" });
        return { status: "unchanged" };
      }
      const followed = src.follow && src.query ? await followArticles(src, html, listUrl) : undefined;
      const found = followed ? followed.found : extractEvents(text, today);
      const kinds: Decision["kind"][] = [];
      let cancelled = 0;
      for (const x of found) {
        if (x.cancelled) {
          cancelled += await hideCancelled(x, src.brandId);
          continue;
        }
        kinds.push(await apply(x, classify(x, { brandId: src.brandId, official: src.official, today, existing: events }), src, src.url, "page"));
      }
      const lastResult = followed
        ? `${followed.stats} → 날짜 ${found.length}개 → ${tally(kinds, cancelled)}`
        : `날짜 ${found.length}개 찾음 → ${tally(kinds, cancelled)}`;
      // 날짜도 못 찾고 글자도 거의 없으면 자바스크립트로 그리는 페이지일 가능성이 큼
      const hint = !found.length && text.length < 200 && !src.render ? "본문이 거의 비어 있음: 자바스크립트 페이지면 '브라우저로 열기'를 켜세요" : "";
      await store.updateSource(src.id, { lastCheckedAt: now, lastChangedAt: now, lastHash: hash, lastError: hint, lastResult });
      return { status: hint ? "empty" : "changed", found: found.length };
    } catch (err) {
      return fail(src, err);
    }
  }

  /**
   * 뉴스·RSS 증거 모으기 (판정은 모든 출처를 모은 뒤 브랜드+행사명별로 한 번에: decideNews).
   * 포털·중계 사이트(AGGREGATOR_DOMAINS)가 옮겨 실은 기사는 독립 언론사가 아니므로 뺀다.
   * 최근 기사 중 제목·요약에 검색어가 있는 것만 보고, 제목에 날짜가 없으면 원문 본문을 열어 본다.
   */
  async function collectNews(src: Source): Promise<{ status: string; found?: number }> {
    try {
      const query = src.query?.trim();
      if (!query) throw new Error("검색어가 없음");
      let all;
      let providers = "";
      if (src.kind === "rss") {
        if (!(await deps.fetcher.allowed(src.url))) throw new Error("robots.txt가 수집을 막음");
        all = parseFeed(await deps.fetcher.get(src.url), src.url);
      } else {
        if (deps.news.searchDetailed) {
          const r = await deps.news.searchDetailed(query);
          all = r.items;
          providers = describeStats(r.stats);
        } else {
          all = await deps.news.search(query);
        }
      }
      const relayed = all.filter((it) => isAggregator(it.publisher)).length;
      const items = all.filter((it) => {
        if (isAggregator(it.publisher)) return false;
        const age = diffDays(it.date, today);
        return age >= 0 && age <= NEWS_MAX_AGE_DAYS && norm(`${it.title} ${it.description}`).includes(norm(query));
      });

      const groups = new Map<string, NewsGroup>();
      const ended = new Set<string>();
      let articlesRead = 0;
      let rendered = 0;
      for (const it of items) {
        let text = `${it.title}\n${it.description}`;
        let found = extractEvents(text, today, { refDate: it.date });
        const mode = articleOpenMode(it.link);
        const canOpen = mode === "plain" || (mode === "render" && rendered < NEWS_MAX_RENDERED);
        if (!found.length && articlesRead < NEWS_MAX_ARTICLES && canOpen) {
          try {
            if (await deps.fetcher.allowed(it.link)) {
              articlesRead++;
              if (mode === "render") rendered++;
              const body = articleSnippets(await deps.fetcher.get(it.link, { render: mode === "render" }), query);
              text = `${text}\n${body}`;
              found = extractEvents(body, today, { refDate: it.date });
            }
          } catch {
            // 기사 하나 못 여는 건 무시
          }
        }
        // 기사 하나가 말하는 할인 정보 (제목·요약·본문 발췌). 이 기사가 뒷받침하는 기간마다 한 표로 센다
        const itemDiscount = extractDiscount(text);
        for (const x of found) {
          if (x.cancelled || diffDays(x.start, x.end) > 60) continue;
          if (x.end < today) {
            ended.add(`${x.start}|${x.end}`);
            continue;
          }
          const key = `${x.start}|${x.end}`;
          const g = groups.get(key) ?? { start: x.start, end: x.end, publishers: new Set<string>(), first: { item: it, src } };
          g.publishers.add(it.publisher);
          if (!g.latest || it.date > g.latest) g.latest = it.date;
          if (itemDiscount) (g.discounts ??= []).push(itemDiscount);
          groups.set(key, g);
        }
      }
      const stats =
        `기사 ${all.length}건` +
        (providers ? `(${providers})` : "") +
        (relayed ? ` (중계 사이트 ${relayed}건 제외)` : "") +
        ` → 최근·검색어 일치 ${items.length}건` +
        (articlesRead ? ` (본문 ${articlesRead}건 열람${rendered ? `, 그중 Google 링크 ${rendered}건 브라우저` : ""})` : "") +
        ` → 기간 ${groups.size}개` +
        (ended.size ? ` · 이미 끝난 기간 ${ended.size}개 제외` : "");
      evidence.push({ src, pool: `${src.brandId}|${norm(eventNameOf(src))}`, groups: [...groups.values()], stats, matched: items.length });
      await store.updateSource(src.id, { lastCheckedAt: now, lastHash: sha(items.map((i) => i.link).sort().join("|")), lastError: "" });
      return { status: "collected", found: groups.size };
    } catch (err) {
      return fail(src, err);
    }
  }

  /** 브랜드+행사명(pool)별로 모든 뉴스·RSS 증거를 합쳐(근사 합의) 판정한다 */
  async function decideNews() {
    const pools = new Map<string, typeof evidence>();
    for (const ev of evidence) pools.set(ev.pool, [...(pools.get(ev.pool) ?? []), ev]);
    for (const list of pools.values()) {
      const brandId = list[0].src.brandId;
      const name = eventNameOf(list[0].src);
      // 같은 기간은 출처를 합친다
      const merged = new Map<string, NewsGroup>();
      for (const g of list.flatMap((e) => e.groups)) {
        const key = `${g.start}|${g.end}`;
        const m = merged.get(key);
        if (m) {
          g.publishers.forEach((p) => m.publishers.add(p));
          if (g.latest && (!m.latest || g.latest > m.latest)) m.latest = g.latest;
          if (g.discounts?.length) m.discounts = [...(m.discounts ?? []), ...g.discounts];
        } else merged.set(key, { ...g, publishers: new Set(g.publishers), ...(g.discounts ? { discounts: [...g.discounts] } : {}) });
      }
      const ranked = clusterRanges([...merged.values()]);
      // 가장 많이 보도된 기간만 믿을 만함 (2곳 이상 + 2위보다 확실히 많음). 다른 기간은 충돌로 보고 사람 확인
      const trusted = (i: number) =>
        i === 0 && ranked[0].publishers.size >= NEWS_MIN_PUBLISHERS && (ranked[1]?.publishers.size ?? 0) < ranked[0].publishers.size;
      // 먼저 기존 뉴스 일정을 바로잡고, 그 결과를 본 상태로 분류한다
      const fixes = await selfCorrect(brandId, name, ranked, ranked.length && trusted(0) ? ranked[0] : undefined, list.some((e) => e.matched > 0));

      const kinds: Decision["kind"][] = [];
      for (const [i, g] of ranked.entries()) {
        const n = g.publishers.size;
        const x: Extracted = {
          title: name,
          start: g.start,
          end: g.end,
          snippet: `[${[...g.publishers].join(", ")}] ${g.first.item.title}`.slice(0, 200),
          hasKeyword: true,
          ...(mostFrequent(g.discounts) ? { discount: mostFrequent(g.discounts) } : {}),
        };
        const reason = n < NEWS_MIN_PUBLISHERS ? `언론 ${n}곳만 보도` : "다른 날짜 보도와 엇갈림";
        const d = classify(x, { brandId, official: trusted(i), today, existing: events, untrustedReason: reason });
        kinds.push(await apply(x, d, g.first.src, g.first.item.link, "news", g.latest));
      }
      const top = ranked
        .slice(0, 3)
        .map((g) => `${g.start.slice(5).replace("-", "/")}~${g.end.slice(5).replace("-", "/")} ${g.publishers.size}곳`)
        .join(", ");
      const verdict = ranked.length
        ? `'${name}' 합산 ${top} → ${tally(kinds, 0, fixes)}`
        : `'${name}' 합산 기간 없음` + (fixes.length ? ` → ${fixes.join(" · ")}` : "");
      for (const ev of list) {
        await store.updateSource(ev.src.id, { lastChangedAt: now, lastResult: `${ev.stats} → ${verdict}` });
      }
    }
  }

  /**
   * 뉴스 근거로 자동 등록한 같은 행사(제목 = 행사명, 아직 안 끝남)를 이번 보도 합의에 맞춰 스스로 고친다.
   * - 믿을 만한 기간이 가까운데(±NEAR_RANGE_DAYS) 날짜가 다름 → 날짜 정정 (확정 유지)
   * - 가까운 기간이 하나도 없고, 근거 기사가 아직 최근(검색 범위 안)이며, 시작 전 → 숨김(unsupported).
   *   그때 근거였던 기사들이 아직 검색되는데 더는 이 날짜를 말하지 않으므로 예전 판단이 틀렸던 것.
   *   근거가 오래돼 기사가 검색 범위를 벗어난 경우(자연스러운 노화)나 이미 시작한 행사는 숨기지 않는다.
   *   검색어에 맞는 기사가 하나도 없으면(검색 장애 등) 판단하지 않는다.
   * - 근거 없음으로 숨겼던 일정에 다시 믿을 만한 기간이 가까우면 → 다시 보이기
   * 고친 결과는 events에 바로 반영되어, 이어지는 분류에서 같은 보도는 "유지"가 된다.
   */
  async function selfCorrect(brandId: string, name: string, ranked: NewsGroup[], top: NewsGroup | undefined, hadArticles: boolean): Promise<string[]> {
    let corrected = 0;
    let hidden = 0;
    let restored = 0;
    for (const e of events) {
      if (e.brandId !== brandId || !isNewsBased(e) || norm(e.title) !== norm(name) || e.end < today) continue;
      if (e.hidden && e.hiddenReason !== "unsupported") continue; // 신고·취소로 숨긴 건 건드리지 않음
      const patch: Partial<SaleEvent> = {};
      if (top && near(top, e)) {
        if (e.missedRuns) patch.missedRuns = 0;
        if (e.hidden) {
          patch.hidden = false;
          restored++;
        }
        if (top.start !== e.start || top.end !== e.end) {
          Object.assign(patch, {
            start: top.start,
            end: top.end,
            status: "confirmed",
            sourceUrl: top.first.item.link,
            verifiedAt: now,
            basis: "news",
            ...(top.latest ? { evidenceDate: top.latest } : {}),
          } satisfies Partial<SaleEvent>);
          const topDiscount = mostFrequent(top.discounts);
          if (topDiscount && canSetDiscount(e)) patch.discount = topDiscount;
          corrected++;
          summary.corrected.push(e.id);
        }
      } else if (ranked.some((g) => near(g, e))) {
        // 신뢰 기준엔 못 미쳐도 근거가 보이면 '안 보인 횟수'를 초기화하고, 근거 부족으로 숨긴 건 다시 보이게
        if (e.missedRuns) patch.missedRuns = 0;
        if (e.hidden) {
          patch.hidden = false;
          restored++;
        }
      } else if (e.hidden && e.missedRuns === undefined) {
        // 예전 규칙(한 번만 안 보여도 숨김)으로 숨겨진 일정: 일단 다시 보이고, 다음 실행에서도 근거가 없으면 다시 숨김
        patch.hidden = false;
        patch.missedRuns = UNSUPPORTED_RUNS_TO_HIDE - 1;
        restored++;
      } else if (!e.hidden && hadArticles && e.start > today && evidenceIsRecent(e)) {
        // 검색 결과는 실행마다 들쭉날쭉하므로 연속으로 근거가 안 보일 때만 숨긴다
        const missed = (e.missedRuns ?? 0) + 1;
        patch.missedRuns = missed;
        if (missed >= UNSUPPORTED_RUNS_TO_HIDE) {
          patch.hidden = true;
          patch.hiddenReason = "unsupported";
          hidden++;
          summary.hidden.push(e.id);
        }
      }
      if (Object.keys(patch).length) {
        await store.updateEvent(e.id, patch);
        Object.assign(e, patch);
      }
    }
    const out: string[] = [];
    if (corrected) out.push(`날짜 정정 ${corrected}`);
    if (hidden) out.push(`근거 사라져 숨김 ${hidden}`);
    if (restored) out.push(`다시 보임 ${restored}`);
    return out;
  }

  /** 근거 기사 날짜(예전 일정은 마지막 확인일)가 아직 뉴스 검색 범위 안쪽(여유 3일)인지 */
  function evidenceIsRecent(e: SaleEvent): boolean {
    const d = e.evidenceDate ?? e.verifiedAt?.slice(0, 10) ?? "";
    if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
    return diffDays(d, today) <= NEWS_MAX_AGE_DAYS - 3;
  }

  /**
   * 뉴스룸·공지 목록에서 검색어가 들어간 글을 열어 본문의 기간을 찾는다.
   * 글의 발행일을 기준으로 "15일부터 25일까지" 같은 표현도 읽는다.
   */
  async function followArticles(src: Source, listHtml: string, listUrl: string): Promise<{ found: Extracted[]; stats: string }> {
    const query = src.query!;
    const name = src.eventName?.trim() || query;
    const out: Extracted[] = [];
    const matching = findLinksByText(listHtml, listUrl, query, Infinity);
    let opened = 0;
    let old = 0;
    for (const link of matching.slice(0, FOLLOW_MAX_LINKS)) {
      try {
        if (!(await deps.fetcher.allowed(link))) continue;
        const html = await deps.fetcher.get(link, { render: src.render });
        opened++;
        const published = publishedDate(html);
        if (published && diffDays(published, today) > 120) {
          old++; // 오래된 보도자료
          continue;
        }
        const snippet = articleSnippets(html, query);
        for (const x of extractEvents(snippet, today, published ? { refDate: published } : {})) {
          out.push({ ...x, title: name, hasKeyword: true });
        }
      } catch {
        // 글 하나 못 여는 건 무시
      }
    }
    // 진단: 목록에 링크가 있었는지, 검색어 글이 있었는지, 실제로 열었는지 나눠서 보여 준다
    const stats =
      `목록 링크 ${countLinks(listHtml)}개 중 '${query}' 글 ${matching.length}개` +
      (matching.length > FOLLOW_MAX_LINKS ? ` (앞 ${FOLLOW_MAX_LINKS}개만)` : "") +
      ` → 열람 ${opened}개` +
      (old ? ` (오래된 글 ${old}개 제외)` : "");
    return { found: out, stats };
  }

  async function testSiteRequest(id: string, url: string): Promise<string> {
    try {
      const robotsAllowed = await deps.fetcher.allowed(url);
      if (!robotsAllowed) {
        await store.updateSiteRequest(id, { status: "failed", test: { at: now, robotsAllowed, pages: [], error: "robots.txt가 수집을 막음" } });
        return "failed";
      }
      // 사용자 요청 주소는 브라우저로 열지 않는다 (안전)
      const home = await deps.fetcher.get(url);
      const urls = [url, ...findEventLinks(home, url)];
      const pages: { url: string; found: number; sample?: string }[] = [];
      for (const u of urls) {
        if (u !== url && !(await deps.fetcher.allowed(u))) continue;
        try {
          const html = u === url ? home : await deps.fetcher.get(u);
          const found = extractEvents(htmlToText(html), today).filter((x) => x.end >= today && x.end <= addDays(today, 200));
          pages.push({ url: u, found: found.length, ...(found[0] ? { sample: `${found[0].title} (${found[0].start}~${found[0].end})` } : {}) });
        } catch {
          pages.push({ url: u, found: 0 });
        }
      }
      const status = pages.some((p) => p.found > 0) ? "ready" : "failed";
      await store.updateSiteRequest(id, {
        status,
        test: { at: now, robotsAllowed, pages, ...(status === "failed" ? { error: "일정을 찾지 못함 (뉴스 검색으로 추가할 수 있어요)" } : {}) },
      });
      return status;
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      await store.updateSiteRequest(id, { status: "failed", test: { at: now, robotsAllowed: true, pages: [], error: msg.slice(0, 200) } });
      return "failed";
    }
  }
}
