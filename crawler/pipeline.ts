import { createHash } from "node:crypto";
import { BRAND_BY_ID, BRANDS } from "../src/data/brands";
import type { Pattern, SaleEvent, Source } from "../src/data/types";
import { addDays, diffDays } from "../src/lib/dates";
import { classify, type Decision } from "./classify";
import { extractDiscount } from "./discount";
import { diagnoseNoRange, extractEndOnly, extractEvents, PAST_REF, shortSample, type EndOnly, type Extracted } from "./extract";
import {
  canonicalName,
  extractSaleNames,
  groupSameSales,
  matchKnownName,
  nameKey,
  nameMatchers,
  nameSearchVariants,
  sameAsKnown,
  type CanonName,
} from "./names";
import {
  COMMUNITY_MAX_AGE_DAYS,
  isChallengePage,
  isCommunity,
  isOfficialEventLink,
  isOfficialHostOf,
  parseCommunityBoard,
  postOutboundLinks,
} from "./community";
import type { Fetcher } from "./fetch";
import { judgeCard, parseListingCards, type ListingCard } from "./listing";
import { articleSnippets, countLinks, findEventLinks, findLinksByText, htmlToText, publishedDate } from "./html";
import { articleOpenMode, describeStats, isAggregator, isUgcItem, parseFeed, type NewsItem, type NewsSearch } from "./news";
import type { HistoryEntry } from "../src/data/history/types";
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
 * 새 행사 찾기 2단계: 언론 2곳 이상이 이름을 보도했는데 날짜 합의가 없으면, 그 이름을 다룬 기사 본문을 더 열어 본다.
 * 이름 하나당 / 실행 전체 / 그중 브라우저로 여는 Google 뉴스 링크(실행 전체) 상한 (예의·Actions 시간)
 */
/** 감시 대상 하나의 최대 시간. 넘으면 "시간 초과"로 기록하고 다음으로 넘어간다 */
export const SOURCE_TIMEOUT_MS = 4 * 60_000;
/** 감시 대상 확인 단계 전체의 시간. 넘으면 남은 대상은 다음 실행으로 미룬다 (Actions 제한 25분 안에서 판정·기록할 여유) */
export const CRAWL_DEADLINE_MS = 15 * 60_000;
export const DISCOVER_FOLLOW_PER_NAME = 6;
export const DISCOVER_FOLLOW_PER_RUN = 40;
export const DISCOVER_FOLLOW_RENDERED_PER_RUN = 12;
/**
 * 날짜 없는 이름을 "브랜드 + 이름"으로 다시 검색하는 횟수 (실행 전체).
 * Google 뉴스 링크는 robots.txt가 막아 본문을 열 수 없으므로, 원문 주소를 주는 검색 결과(Bing 등)를 더 얻으려는 것.
 */
export const DISCOVER_NAME_SEARCH_PER_RUN = 15;
/** 커뮤니티: 게시판 하나에서 글 속 링크를 보려고 여는 글 수 (피드 요약에 링크가 없을 때만) */
export const COMMUNITY_MAX_POSTS_OPENED = 3;
/** 커뮤니티: 글 속 공식몰 행사 페이지를 여는 수 (게시판 하나당 / 실행 전체) */
export const COMMUNITY_MAX_OFFICIAL_PER_SOURCE = 2;
export const COMMUNITY_MAX_OFFICIAL_PER_RUN = 8;
/**
 * 검색 결과의 블로그·카페 글(UGC): 글 속 공식몰 행사 링크를 보려고 여는 글 수 (실행 전체).
 * 카페 글은 로그인이 필요한 곳이 많아 열지 않는다 (우회하지 않음)
 */
export const UGC_MAX_POSTS_OPENED_PER_RUN = 6;
/**
 * 기획전·이벤트 목록(kind "listing"): 실행 전체에서 여는 목록 페이지 수 / 목록 감시에 쓰는 시간 상한.
 * 카드마다 페이지를 열지 않고 목록에 적힌 기간만 읽는다 (감시 대상 하나는 SOURCE_TIMEOUT_MS 안에서)
 */
export const LISTING_MAX_PAGES_PER_RUN = 12;
export const LISTING_RUN_TIME_MS = 5 * 60_000;
/** 목록 하나에서 바로 등록하는 새 행사 수 (나머지는 승인 대기) / 승인 대기로 올리는 수 */
export const LISTING_MAX_CREATE_PER_SOURCE = 3;
export const LISTING_MAX_CANDIDATES_PER_SOURCE = 10;
/** 이 문구가 note에 있는 기획전 목록 감시는 자동 등록하지 않는다 (관리 화면에서 note를 지우면 자동 등록 시작) */
export const LISTING_UNVERIFIED_NOTE = "첫 실행 확인 필요";
/** 커뮤니티 단서만으로 승인 대기에 올리려면 필요한 서로 다른 글 수 (블로그·카페는 서로 다른 블로그·카페 수) */
export const COMMUNITY_MIN_POSTS = 2;
/** 커뮤니티 글 제목에서 뽑은 이름은 이런 말로 끝나야 행사로 본다 (상품 하나의 "특가"·"할인"은 제외) */
const COMMUNITY_EVENT_NAME = /(세일|페스타|페스티벌|페스티발|축제|위크|데이|블프|블랙\s*프라이데이|대전|십일절|sale|week|day|festa|festival)$/i;

// 포털·중계 사이트 판별과 기사 여는 방법은 news.ts에 있다 (검색원 합치기에서도 쓰므로)
export { AGGREGATOR_DOMAINS, articleOpenMode, isAggregator } from "./news";

/**
 * 일정의 근거. 예전 일정은 basis가 없으므로, 자동 등록 + 요약이 "[언론사, …] 기사 제목" 형식이면 뉴스 근거로 본다.
 */
export function basisOf(e: SaleEvent): SaleEvent["basis"] {
  if (e.basis) return e.basis;
  if (e.origin !== "auto") return undefined;
  return e.summary?.startsWith("[") ? "news" : "page";
}

/** 뉴스가 기존 일정을 뒷받침할 때의 근거: 공식 공지(page)는 지키고, 이용자 제보(report)는 뉴스 근거로 올린다 */
export function newsTouchBasis(e: SaleEvent): "news" | "page" {
  return basisOf(e) === "page" ? "page" : "news";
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
  /** 새 행사 찾기(discover)로 처음 등록한 행사 */
  discovered: { brandId: string; name: string; start: string; end: string }[];
  /** 반복이 보여 꺼진 채로 제안한 패턴 ("브랜드|행사명") */
  suggestedPatterns: string[];
  /**
   * 새 행사 찾기에서 기사 본문을 열었는데 기간을 못 읽은 문장 샘플 (브랜드당 최대 DISCOVER_SAMPLES_PER_BRAND개,
   * 각 DISCOVER_SAMPLE_CHARS자). 실행 기록 파일(last-run.json)에만 쓰고 Firestore에는 넣지 않는다. 없으면 생략
   */
  discoverSamples?: { brandId: string; reason: string; text: string }[];
}

/**
 * 새 행사 찾기 본문 진단 집계 → " (본문 13건: snippet 없음 8 · 날짜 없음 3 · 지난 기간 2)". 많은 이유부터. 없으면 ""
 * (기사 하나는 한 건으로 센다)
 */
export function diagText(diag: Map<string, number>): string {
  const total = [...diag.values()].reduce((a, b) => a + b, 0);
  if (!total) return "";
  const parts = [...diag].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${k} ${n}`);
  return ` (본문 ${total}건: ${parts.join(" · ")})`;
}

/** 값별 개수 */
const countValues = (m: Map<string, string>) => {
  const out = new Map<string, number>();
  for (const v of m.values()) out.set(v, (out.get(v) ?? 0) + 1);
  return out;
};

/** 진단 샘플 수·길이 (기사 본문을 저장하지 않도록 짧게) */
export const DISCOVER_SAMPLES_PER_BRAND = 2;
export const DISCOVER_SAMPLE_CHARS = 80;

export interface Deps {
  fetcher: Fetcher;
  news: NewsSearch;
}

/** 이 일 수 이내로 시작·종료일이 다른 보도는 같은 행사로 본다 (예: 11/29~12/7 와 11/30~12/6) */
export const NEAR_RANGE_DAYS = 2;
/** 뉴스 근거가 이 횟수만큼 연속으로 안 보이면 숨긴다 (하루 2번 실행 → 약 1.5일) */
export const UNSUPPORTED_RUNS_TO_HIDE = 3;

type NewsGroup = RangeGroup<{ item: NewsItem; src: Source }>;

/** 새 행사 찾기: 기사에서 찾은 행사 이름 하나의 증거 */
interface DiscoveredName {
  /** 기사에 나온 모양 (가장 많이 나온 것을 표시용으로) */
  forms: string[];
  /** 이름을 언급한 언론사 (날짜가 없어도) */
  publishers: Set<string>;
  /** 이름 + 기간을 함께 보도한 묶음 (기간별) */
  groups: Map<string, NewsGroup>;
  /** 이 이름을 언급한 기사 (본문을 더 열어 볼 때 쓴다) */
  mentions: NewsItem[];
  /** 비교용 이름 (같은 행사의 다른 이름을 묶은 대표) */
  canon?: CanonName;
}

/** 같은 기간 묶음끼리 합치기 (언론사·최근 기사 날짜·할인 정보) */
function mergeGroupsInto(target: Map<string, NewsGroup>, from: Map<string, NewsGroup>) {
  for (const [rk, g] of from) {
    const x = target.get(rk);
    if (x) {
      g.publishers.forEach((p) => x.publishers.add(p));
      if (x.endOnly && g.start < x.start) x.start = g.start;
      if (g.latest && (!x.latest || g.latest > x.latest)) x.latest = g.latest;
      if (g.discounts?.length) x.discounts = [...(x.discounts ?? []), ...g.discounts];
    } else target.set(rk, { ...g, publishers: new Set(g.publishers), ...(g.discounts ? { discounts: [...g.discounts] } : {}) });
  }
}

/**
 * 같은 행사의 다른 이름("무진장 26 겨울 블프", "무진장 겨울 블프", "무진장 블프")을 하나로 합친다.
 * 키는 비교용 이름(canonicalName)의 key.
 */
export function mergeDiscoveredNames(entries: DiscoveredName[], aliases: string[]): Map<string, DiscoveredName> {
  const grouped = groupSameSales(
    entries.map((d) => ({ name: mostFrequent(d.forms) ?? d.forms[0], weight: d.publishers.size, d })),
    aliases,
  );
  const out = new Map<string, DiscoveredName>();
  for (const { canon, members } of grouped) {
    const m: DiscoveredName = { forms: [], publishers: new Set(), groups: new Map(), mentions: [], canon };
    const seen = new Set<string>();
    for (const { d } of members) {
      m.forms.push(...d.forms);
      d.publishers.forEach((p) => m.publishers.add(p));
      mergeGroupsInto(m.groups, d.groups);
      for (const it of d.mentions) {
        if (seen.has(it.link)) continue;
        seen.add(it.link);
        m.mentions.push(it);
      }
    }
    out.set(canon.key, m);
  }
  return out;
}

/** 이름에 언론 합의(NEWS_MIN_PUBLISHERS곳 이상이 같은 기간)가 있는지 */
const hasConsensus = (d: Pick<DiscoveredName, "groups">) =>
  (clusterRanges([...d.groups.values()].filter((g) => !g.endOnly))[0]?.publishers.size ?? 0) >= NEWS_MIN_PUBLISHERS;

/** 커뮤니티 글 하나가 가리키는 브랜드·행사 */
interface CommunitySignal {
  src: Source;
  site: string;
  brandId: string;
  /** 표시 이름 (알려진 이름이 제목에 있으면 그것) */
  name: string;
  link: string;
  title: string;
  date: string;
  /** 제목에서 읽은 기간 */
  ranges: { start: string; end: string }[];
  /** 글 속 공식몰 행사 페이지에서 읽은 기간 (공식 근거) */
  official: { x: Extracted; url: string }[];
  /** 글쓴 곳 (블로그·카페는 "도메인/이름"). 같은 곳의 글 여러 개는 한 건으로 센다. 없으면 글 주소로 센다 */
  author?: string;
}

/** 반복 제안: 시작일(매월 며칠)이 이 일 수 안쪽으로 모이면 같은 주기로 본다 */
export const RECUR_DAY_TOLERANCE = 3;

/** 브랜드를 부르는 이름들 (brands.ts의 aliases + 이름). 모르는 브랜드면 검색어에서 "할인 행사" 등을 뗀 말 */
export function aliasesOf(brandId: string, query?: string): string[] {
  const b = BRAND_BY_ID[brandId];
  const fromQuery = query?.replace(/\s*(할인\s*행사|할인|세일|행사|이벤트)\s*$/, "").trim();
  const list = [...(b?.aliases ?? []), ...(b ? [b.name] : []), ...(!b && fromQuery ? [fromQuery] : [])];
  return [...new Set(list.filter((a) => a.trim().length >= 2))];
}

/** 가운데 값 (짝수 개면 아래쪽) */
const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];

interface RangeGroup<T> {
  start: string;
  end: string;
  publishers: Set<string>;
  first: T;
  /** 이 기간을 보도한 가장 최근 기사 날짜 (YYYY-MM-DD) */
  latest?: string;
  /** 이 기간을 뒷받침한 기사들에서 읽은 할인 정보 (기사마다 하나, 비어 있으면 생략) */
  discounts?: string[];
  /** 종료일만 보도된 묶음 ("오는 15일까지"): start는 가장 이른 기사 날짜. 합의·자동 등록에 쓰지 않고 승인 대기로만 */
  endOnly?: boolean;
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

const sha = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 16);
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
};
/** 뉴스·RSS 감시 대상의 행사명 (같은 행사명끼리 증거를 합친다) */
const eventNameOf = (src: Source) => src.eventName?.trim() || src.query?.trim() || "";
const near = (a: { start: string; end: string }, b: { start: string; end: string }) =>
  Math.abs(diffDays(a.start, b.start)) <= NEAR_RANGE_DAYS && Math.abs(diffDays(a.end, b.end)) <= NEAR_RANGE_DAYS;

/** opts.history: 최근 5년 과거 일정 (예상 일정 규칙 학습용, 없으면 쓰지 않음) */
export async function runCrawl(store: Store, deps: Deps, opts: {
    today: string;
    now: string;
    force?: boolean;
    history?: HistoryEntry[];
    /** 감시 대상 하나의 시간 제한 (기본 SOURCE_TIMEOUT_MS) */
    sourceTimeoutMs?: number;
    /** 감시 대상 확인 단계 전체 시간 (기본 CRAWL_DEADLINE_MS) */
    deadlineMs?: number;
    /** 진행 상황 출력 (Actions 로그에서 어디서 오래 걸렸는지 보려고) */
    log?: (line: string) => void;
  },
): Promise<RunSummary> {
  const { today, now } = opts;
  const summary: RunSummary = { at: now, sources: [], created: [], confirmed: [], corrected: [], predicted: [], candidates: 0, hidden: [], siteRequests: [], discovered: [], suggestedPatterns: [] };
  const events: SaleEvent[] = await store.events();
  /** pool = 브랜드 + 행사명. 같은 브랜드라도 행사가 다르면 따로 판정 (컬리푸드페스타 ≠ 컬리뷰티페스타) */
  const evidence: { src: Source; pool: string; groups: NewsGroup[]; stats: string; matched: number }[] = [];

  /** 새 행사 찾기 증거: 감시 대상별로 행사 이름 → 기간 묶음 */
  const discoverEvidence: { src: Source; stats: string; names: Map<string, DiscoveredName> }[] = [];
  /** 새 행사 찾기 진단 샘플 (브랜드별, 실행 기록 파일에만) */
  const discoverSamples = new Map<string, { reason: string; text: string }[]>();
  /** 샘플로 남길 이유의 우선순위 (앞일수록 고칠 단서가 됨) */
  const SAMPLE_PRIORITY = ["날짜 형식 모름", "과거 언급", "날짜 없음"];
  const addDiscoverSample = (brandId: string, reason: string, line: string) => {
    const rank = SAMPLE_PRIORITY.indexOf(reason);
    if (rank < 0) return;
    const text = shortSample(line, DISCOVER_SAMPLE_CHARS);
    const list = discoverSamples.get(brandId) ?? [];
    if (list.some((x) => x.text === text)) return;
    list.push({ reason, text });
    list.sort((a, b) => SAMPLE_PRIORITY.indexOf(a.reason) - SAMPLE_PRIORITY.indexOf(b.reason));
    discoverSamples.set(brandId, list.slice(0, DISCOVER_SAMPLES_PER_BRAND));
  };

  /** 커뮤니티 단서 (게시판별로 모으고 decideCommunity에서 브랜드+행사별로 판정) */
  /** viaSearch: 뉴스·새 행사 찾기 검색 결과의 블로그·카페 글 (그 감시 대상의 진단은 뉴스 쪽에서 쓴다) */
  const communityEvidence: { src: Source; stats: string; signals: CommunitySignal[]; viaSearch?: boolean }[] = [];
  /** 이번 실행에서 쓴 요청 수 (실행 전체 상한용) */
  const budget = { discoverFollow: 0, discoverRendered: 0, discoverSearch: 0, communityOfficial: 0, ugcPosts: 0, listingPages: 0, listingMs: 0 };
  /** 블로그 글에서 꺼낸 링크 (같은 글을 다시 열지 않도록) */
  const ugcLinks = new Map<string, string[]>();
  const officialSeen = new Set<string>();
  const knownPatterns = await store.allPatterns();
  const reportedNames = (await store.approvedReportNames?.()) ?? [];

  // 1) 감시 대상 확인 (공지 페이지, 뉴스 검색, 새 행사 찾기, 커뮤니티)
  const activeSources = await store.sources();
  const startedAt = Date.now();
  const deadline = opts.deadlineMs ?? CRAWL_DEADLINE_MS;
  const perSource = opts.sourceTimeoutMs ?? SOURCE_TIMEOUT_MS;
  for (const src of activeSources) {
    // 실행 전체 시간이 다 되면 남은 감시 대상은 다음 실행으로 미룬다 (Actions 시간 제한에 걸려 기록도 못 남기지 않게)
    if (Date.now() - startedAt > deadline) {
      summary.sources.push({ id: src.id, status: "skipped-time" });
      continue;
    }
    const t0 = Date.now();
    const work =
      src.kind === "news" || src.kind === "rss"
        ? collectNews(src)
        : src.kind === "discover"
          ? collectDiscover(src)
          : src.kind === "community"
            ? collectCommunity(src)
            : src.kind === "listing"
              ? checkListing(src)
              : checkPage(src);
    // 감시 대상 하나가 응답 없이 멈춰도 전체가 멈추지 않도록 시간 제한
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((resolve) => {
      timer = setTimeout(() => resolve("timeout"), perSource);
    });
    const res = await Promise.race([work, timeout]).finally(() => clearTimeout(timer));
    if (res === "timeout") {
      work.catch(() => {}); // 늦게 끝나거나 실패해도 무시
      await store.updateSource(src.id, { lastCheckedAt: now, lastError: `시간 초과 (${Math.round(perSource / 1000)}초 안에 끝나지 않음)` }).catch(() => {});
      summary.sources.push({ id: src.id, status: "timeout" });
    } else {
      summary.sources.push({ id: src.id, ...res });
    }
    opts.log?.(`${res === "timeout" ? "시간 초과" : res.status} ${((Date.now() - t0) / 1000).toFixed(1)}초 · ${src.kind ?? "page"} ${src.brandId} ${src.query ?? src.url}`);
  }
  await decideNews();
  // 감시 중인 행사의 판정이 끝난 뒤에 (이미 등록된 일정은 중복으로 만들지 않도록)
  await decideDiscover();
  // 커뮤니티 단서는 마지막에: 뉴스·공식 근거로 이미 확정된 일정은 다시 묻지 않는다
  await decideCommunity();

  // 2) 반복 패턴·작년 일정으로 예상 일정 채우기 (수집 결과를 반영한 뒤에)
  for (const e of predictEvents(await store.patterns(), events, today, now, { history: opts.history })) {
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
      // 관리자가 이미 확인한 신고는 빼고 센다
      const hide = n - (e.reportsReviewed ?? 0) >= HIDE_AT_REPORTS;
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

  const samples = [...discoverSamples].flatMap(([brandId, list]) => list.map((x) => ({ brandId, ...x })));
  if (samples.length) summary.discoverSamples = samples;
  return summary;

  /**
   * 이 브랜드의 알려진 행사 이름 (앞이 우선): 과거 기록 → 반복 패턴 → 감시 중인 뉴스·RSS·뉴스룸 → 일정 제목.
   * 새 행사 찾기가 이미 아는 행사를 "새 행사"로 다시 찾지 않도록, 그리고 같은 행사의 다른 이름을 하나로 부르도록 쓴다.
   */
  function knownNamesOf(brandId: string): string[] {
    const list = [
      ...(opts.history ?? []).filter((h) => h.brandId === brandId).map((h) => h.series),
      ...knownPatterns.filter((p) => p.brandId === brandId).map((p) => p.title),
      ...activeSources.filter((s) => s.brandId === brandId && s.kind !== "discover" && s.kind !== "community").map(eventNameOf),
      ...events.filter((e) => e.brandId === brandId && !e.sample).map((e) => e.title),
      // 승인된 이용자 제보 (일정이 지워지거나 이름이 바뀌어도 다음 수집에서 같은 행사로 알아보도록)
      ...reportedNames.filter((r) => r.brandId === brandId).map((r) => r.title),
    ];
    return [...new Set(list.map((x) => x.trim()).filter((x) => x.length >= 2))];
  }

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
        basis === "page" ? { verifiedAt: now, ...(src.official ? { basis } : {}) } : { verifiedAt: now, basis: newsTouchBasis(e), ...dated };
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
      if (e.brandId !== brandId || e.hidden || e.origin === "manual" || e.origin === "history" || !e.origin) continue;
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
   * 공식몰 기획전·이벤트 목록에서 처음 보는 행사 찾기 (kind "listing").
   * - robots.txt가 막으면 읽지 않는다. 403·봇 확인·로그인 페이지는 우회하지 않고 "막힘"으로 남긴다
   * - 카드(제목·기간 문구·링크)만 보고, 쿠폰·응모·출석 등 비세일 카드, 상시 기획전, 60일 넘는 기간, 끝난 행사는 거른다
   * - 알려진 행사 이름(과거 기록·패턴·감시 중인 이름·일정 제목)과 같은 카드는 다루지 않는다 (새 이름만)
   * - 공식 도메인 목록 + 세일 이름 모양 + 가까운 기존 일정 없음 → basis "page"로 등록(공식 페이지 규칙과 같음)하고
   *   그 이름을 감시하는 뉴스 검색을 추가한다. 목록 하나에서 LISTING_MAX_CREATE_PER_SOURCE개까지
   * - 그 밖(공식 도메인 아님, 이름이 애매함, 가까운 일정과 겹침, 등록 상한 초과)은 승인 대기
   * 저장하는 것은 행사 이름·기간·카드 링크뿐 (요약도 "카드 제목 · 기간 문구")
   */
  async function checkListing(src: Source): Promise<{ status: string; found?: number }> {
    const blocked = async (why: string) => {
      await store.updateSource(src.id, { lastCheckedAt: now, lastError: `막힘: ${why}` });
      return { status: "blocked" };
    };
    if (budget.listingPages >= LISTING_MAX_PAGES_PER_RUN || budget.listingMs >= LISTING_RUN_TIME_MS) {
      return { status: "skipped-budget" };
    }
    const t0 = Date.now();
    try {
      if (!(await deps.fetcher.allowed(src.url))) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "robots.txt가 수집을 막음 (읽지 않음)" });
        return { status: "robots-blocked" };
      }
      budget.listingPages++;
      let html: string;
      try {
        html = await deps.fetcher.get(src.url, { render: src.render });
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (/^HTTP (?:401|403|429)\b/.test(msg)) return blocked(`${msg} (봇 차단 가능성, 우회하지 않음)`);
        if (/차단 가능성/.test(msg)) return blocked(msg);
        throw err;
      }
      if (isChallengePage(html)) return blocked("봇 확인 페이지 (Cloudflare 등, 우회하지 않음)");
      const cards = parseListingCards(html, src.url, { selector: src.selector, cardSelector: src.cardSelector });
      if (!cards.length) {
        if (/<input[^>]+type=["']?password/i.test(html)) return blocked("로그인 페이지로 보임 (우회하지 않음)");
        const hint = src.render ? "" : " · 자바스크립트 목록이면 '브라우저로 열기'를 켜세요";
        await store.updateSource(src.id, {
          lastCheckedAt: now,
          lastError: `카드 0개 (목록 모양을 못 찾음: 카드 선택자 지정 필요${hint})`,
          lastResult: "카드 0개",
        });
        return { status: "empty", found: 0 };
      }
      const hash = sha(cards.map((c) => `${c.title}|${c.period}|${c.link}`).join("\n"));
      if (!opts.force && hash === src.lastHash) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "" });
        return { status: "unchanged" };
      }
      const r = await judgeListing(src, cards);
      await store.updateSource(src.id, { lastCheckedAt: now, lastChangedAt: now, lastHash: hash, lastError: "", lastResult: r.text });
      return { status: "changed", found: r.fresh };
    } catch (err) {
      return fail(src, err);
    } finally {
      budget.listingMs += Date.now() - t0;
    }
  }

  /** 기획전 목록 카드 판정·반영. 결과 요약 문자열을 돌려준다 */
  async function judgeListing(src: Source, cards: ListingCard[]): Promise<{ fresh: number; text: string }> {
    const brandId = src.brandId;
    const aliases = aliasesOf(brandId);
    const known = knownNamesOf(brandId);
    const official = src.official && isOfficialHostOf(src.url, brandId);
    const count = { nonSale: 0, always: 0, noPeriod: 0, tooLong: 0, ended: 0, known: 0, created: 0, pending: 0, existing: 0, overflow: 0 };
    const seen = new Set<string>();
    let fresh = 0;
    for (const card of cards) {
      const v = judgeCard(card, today, { aliases, known });
      if (v.kind === "non-sale") count.nonSale++;
      else if (v.kind === "always") count.always++;
      else if (v.kind === "no-period") count.noPeriod++;
      else if (v.kind === "too-long") count.tooLong++;
      else if (v.kind === "ended") count.ended++;
      else if (v.kind === "known") count.known++;
      if (v.kind !== "new") continue;
      const key = `${nameKey(v.name)}|${v.start}|${v.end}`;
      if (seen.has(key)) continue;
      seen.add(key);
      fresh++;
      const x: Extracted = {
        title: v.name,
        start: v.start,
        end: v.end,
        snippet: `[기획전 목록] ${card.title}${card.period ? ` · ${card.period}` : ""}`.slice(0, 200),
        hasKeyword: v.sure,
      };
      const same = (title: string) => nameKey(title) === nameKey(v.name) || sameAsKnown(v.name, title, aliases);
      // 신고·취소 등으로 숨긴 같은 행사는 되살리지 않는다
      if (events.some((e) => e.hidden && e.brandId === brandId && same(e.title) && near(e, x))) {
        count.known++;
        continue;
      }
      const related = events.find(
        (e) => !e.hidden && e.brandId === brandId && ((e.start <= x.end && e.end >= x.start) || Math.abs(diffDays(e.start, x.start)) <= 7),
      );
      let d: Decision;
      if (related && same(related.title)) {
        count.existing++;
        continue;
      } else if (related) {
        d = { kind: "candidate", reason: `기획전 목록 · 새 이름 · 기존 '${related.title}'과 기간이 가까움` };
      } else if (!official) {
        d = { kind: "candidate", reason: "기획전 목록 · 공식 도메인이 아님" };
      } else if (!v.sure) {
        d = { kind: "candidate", reason: "기획전 목록 · 세일 행사 이름인지 확인 필요" };
      } else if (src.note?.includes(LISTING_UNVERIFIED_NOTE)) {
        // 주소·카드 추출을 아직 실제 실행으로 확인하지 않은 목록: 관리자가 결과를 보고 note를 지우기 전까지 승인 대기로만
        d = { kind: "candidate", reason: "기획전 목록 · 첫 실행 확인 전 (자동 등록 보류)" };
      } else if (count.created >= LISTING_MAX_CREATE_PER_SOURCE) {
        d = { kind: "candidate", reason: `기획전 목록 · 한 번에 많이 발견됨 (자동 등록은 ${LISTING_MAX_CREATE_PER_SOURCE}개까지)` };
      } else {
        d = classify(x, { brandId, official: true, today, existing: [] });
      }
      if (d.kind === "candidate" && count.pending >= LISTING_MAX_CANDIDATES_PER_SOURCE) {
        count.overflow++;
        continue;
      }
      const kind = await apply(x, d, src, card.link, "page");
      if (kind === "create") {
        count.created++;
        summary.discovered.push({ brandId, name: v.name, start: x.start, end: x.end });
        await addTrackingSource(brandId, v.name, aliases, BRAND_BY_ID[brandId]?.url ?? src.url);
      } else if (kind === "candidate") count.pending++;
    }
    const drop = [
      count.nonSale && `비세일 ${count.nonSale}`,
      count.always && `상시 ${count.always}`,
      count.noPeriod && `기간 없음 ${count.noPeriod}`,
      count.tooLong && `60일 초과 ${count.tooLong}`,
      count.ended && `끝남 ${count.ended}`,
      count.known && `아는 행사 ${count.known}`,
    ].filter(Boolean);
    const text =
      `카드 ${cards.length}개${drop.length ? ` (${drop.join(" · ")})` : ""} → 새 이름 ${fresh}개 → 등록 ${count.created} · 대기 ${count.pending}` +
      (count.existing ? ` · 기존 일정 ${count.existing}` : "") +
      (count.overflow ? ` · 대기 상한 초과 ${count.overflow}` : "") +
      (official ? "" : " · 공식 도메인 아님");
    return { fresh, text };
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
      // 커뮤니티 글은 단서일 뿐 언론 보도가 아니므로 합의의 출처로 세지 않는다 (커뮤니티 감시 대상이 따로 본다)
      const fromCommunity = all.filter((it) => !isAggregator(it.publisher) && !isUgcItem(it) && isCommunity(it.publisher)).length;
      // 블로그·카페 글도 합의에 세지 않고 커뮤니티 단서로 넘긴다
      const ugc = all.filter((it) => !isAggregator(it.publisher) && isUgcItem(it));
      const items = all.filter((it) => {
        if (isAggregator(it.publisher) || isCommunity(it.publisher) || isUgcItem(it)) return false;
        const age = diffDays(it.date, today);
        return age >= 0 && age <= NEWS_MAX_AGE_DAYS && norm(`${it.title} ${it.description}`).includes(norm(query));
      });
      const ugcStats = await collectUgc(src, ugc, (it) =>
        norm(`${it.title} ${it.description}`).includes(norm(query)) ? [{ brandId: src.brandId, name: eventNameOf(src) }] : [],
      );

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
        (fromCommunity ? ` (커뮤니티 ${fromCommunity}건 제외)` : "") +
        ugcStats +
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

  /**
   * 새 행사 찾기 증거 모으기 (판정은 decideDiscover).
   * 브랜드 이름으로 검색한 최근 기사 중 제목·요약에 브랜드가 나온 것에서 따옴표 속 행사 이름을 뽑고,
   * 이름이 나온 문장(없으면 같은 글의 다른 줄, 그래도 없으면 기사 본문의 이름 주변)에서 기간을 찾는다.
   * 같은 행사의 다른 이름("무진장 26 겨울 블프" / "무진장 겨울 블프")은 하나로 합친다.
   * 2단계: 언론 2곳 이상이 이름을 보도했는데 날짜 합의가 없으면, 그 이름을 다룬 다른 언론사 기사 본문을 더 열어
   * 이름 주변에서 기간을 찾는다 (이름당 DISCOVER_FOLLOW_PER_NAME, 실행 전체 DISCOVER_FOLLOW_PER_RUN건까지).
   */
  async function collectDiscover(src: Source): Promise<{ status: string; found?: number }> {
    try {
      const query = src.query?.trim();
      if (!query) throw new Error("검색어가 없음");
      const aliases = aliasesOf(src.brandId, query);
      if (!aliases.length) throw new Error("브랜드 이름을 모름");
      let all: NewsItem[];
      let providers = "";
      if (deps.news.searchDetailed) {
        const r = await deps.news.searchDetailed(query);
        all = r.items;
        providers = describeStats(r.stats);
      } else {
        all = await deps.news.search(query);
      }
      const relayed = all.filter((it) => isAggregator(it.publisher)).length;
      const fromCommunity = all.filter((it) => !isAggregator(it.publisher) && !isUgcItem(it) && isCommunity(it.publisher)).length;
      const ugc = all.filter((it) => !isAggregator(it.publisher) && isUgcItem(it));
      const ugcStats = await collectUgc(src, ugc, (it) => matchCommunityPost(`${it.title} ${it.description}`).filter((m) => m.brandId === src.brandId));
      const items = all.filter((it) => {
        if (isAggregator(it.publisher) || isCommunity(it.publisher) || isUgcItem(it)) return false;
        const age = diffDays(it.date, today);
        const hay = norm(`${it.title} ${it.description}`);
        return age >= 0 && age <= NEWS_MAX_AGE_DAYS && aliases.some((a) => hay.includes(norm(a)));
      });
      // 다른 브랜드 이름·행사명 (다른 회사 행사를 이 브랜드 것으로 잡지 않도록)
      const otherAliases = BRANDS.filter((b) => b.id !== src.brandId).flatMap((b) => (b.aliases ?? [b.name]).filter((a) => a.length >= 2));
      const otherNames = new Set(
        activeSources.filter((s) => s.brandId !== src.brandId && s.kind !== "discover" && s.kind !== "community" && s.query).map((s) => nameKey(eventNameOf(s))),
      );
      const mentions = (text: string, list: string[]) => list.some((a) => norm(text).includes(norm(a)));

      const raw = new Map<string, DiscoveredName>();
      /** 열어 본 기사 본문 (null = 못 엶). 2단계에서 다시 요청하지 않도록 */
      const bodies = new Map<string, string | null>();
      let articlesRead = 0;
      let rendered = 0;
      /**
       * 본문을 열어 이름 주변을 본 결과 (기사 주소 → 이유, 진단용. 원문은 남기지 않음).
       * 같은 기사를 여러 번 보면(다른 이름, 2단계) 처음 결과를 쓰되 기간을 찾은 결과가 있으면 그것으로
       */
      const diagByLink = new Map<string, string>();
      const FOUND = new Set(["기간 찾음", "종료일만"]);
      const note = (link: string, reason: string) => {
        const prev = diagByLink.get(link);
        if (!prev || (FOUND.has(reason) && !FOUND.has(prev)) || (reason === "기간 찾음" && prev === "종료일만")) diagByLink.set(link, reason);
      };
      /** 쓰지 않는 기간이면 그 이유 (취소·60일 초과·이미 끝남) */
      const rejectReason = (x: { start: string; end: string; cancelled?: boolean }) =>
        x.cancelled ? "취소" : diffDays(x.start, x.end) > 60 ? "60일 초과" : x.end < today ? "지난 기간" : undefined;
      const addRange = (d: DiscoveredName, x: Extracted, it: NewsItem, discount: string | undefined) => {
        if (rejectReason(x)) return false;
        const rk = `${x.start}|${x.end}`;
        const g = d.groups.get(rk) ?? { start: x.start, end: x.end, publishers: new Set<string>(), first: { item: it, src } };
        g.publishers.add(it.publisher);
        if (!g.latest || it.date > g.latest) g.latest = it.date;
        if (discount) (g.discounts ??= []).push(discount);
        d.groups.set(rk, g);
        return true;
      };
      /** 종료일만 보도 ("오는 15일까지"): 따로 묶어 둔다 (합의·자동 등록에 쓰지 않음) */
      const addEndOnly = (d: DiscoveredName, x: EndOnly, it: NewsItem) => {
        if (rejectReason(x)) return false;
        const rk = `~|${x.end}`;
        const g: NewsGroup = d.groups.get(rk) ?? { start: x.start, end: x.end, publishers: new Set<string>(), first: { item: it, src }, endOnly: true };
        if (x.start < g.start) g.start = x.start;
        g.publishers.add(it.publisher);
        if (!g.latest || it.date > g.latest) g.latest = it.date;
        d.groups.set(rk, g);
        return true;
      };
      /**
       * 기사 본문의 이름 주변에서 기간을 찾아 넣고, 결과를 진단에 센다.
       * "range": 온전한 기간을 넣음, "end": 종료일만 넣음, null: 못 찾음 (이유는 diag에)
       */
      const examineBody = (d: DiscoveredName, it: NewsItem, body: string, matchers: (string | string[])[], label: string, headText: string) => {
        const snippet = articleSnippets(body, matchers);
        const discount = extractDiscount(`${headText}\n${snippet}`);
        const ranges = extractEvents(snippet, today, { refDate: it.date, fallbackTitle: label });
        let added = false;
        for (const x of ranges) added = addRange(d, x, it, discount) || added;
        if (added) {
          note(it.link, "기간 찾음");
          return "range" as const;
        }
        if (ranges.length) {
          note(it.link, rejectReason(ranges[0]) ?? "제외");
          return null;
        }
        const ends = extractEndOnly(snippet, it.date);
        let endAdded = false;
        for (const x of ends) endAdded = addEndOnly(d, x, it) || endAdded;
        if (endAdded) {
          note(it.link, "종료일만");
          return "end" as const;
        }
        if (ends.length) {
          note(it.link, rejectReason(ends[0]) ?? "제외");
          return null;
        }
        const { reason, sample } = diagnoseNoRange(snippet);
        note(it.link, reason);
        if (sample) addDiscoverSample(src.brandId, reason, sample);
        return null;
      };
      for (const it of items) {
        const text = `${it.title}\n${it.description}`;
        const found = extractSaleNames(text, aliases).filter(
          (n) =>
            !(mentions(n.sentence, otherAliases) && !mentions(n.sentence, aliases)) &&
            !mentions(n.name, otherAliases) &&
            !otherNames.has(nameKey(n.name)),
        );
        if (!found.length) continue;
        const byName = new Map<string, string[]>();
        for (const n of found) byName.set(nameKey(n.name), [...(byName.get(nameKey(n.name)) ?? []), n.name]);
        for (const [key, forms] of byName) {
          const d = raw.get(key) ?? { forms: [], publishers: new Set<string>(), groups: new Map<string, NewsGroup>(), mentions: [] };
          d.forms.push(...forms);
          d.publishers.add(it.publisher);
          if (!d.mentions.some((m) => m.link === it.link)) d.mentions.push(it);
          raw.set(key, d);

          // 1) 이름이 나온 문장 2) 같은 글에서 이름이 나온 다른 줄 3) 기사 본문의 이름 주변
          const sentences = found.filter((n) => nameKey(n.name) === key).map((n) => n.sentence);
          let ranges = sentences.flatMap((s) => extractEvents(s, today, { refDate: it.date }));
          if (!ranges.length) {
            const lines = text.split(/\n+/).filter((l) => norm(l).includes(key));
            ranges = extractEvents(lines.join("\n"), today, { refDate: it.date });
          }
          if (ranges.length) {
            // 기사 하나가 말하는 할인 정보 (제목·요약, 뉴스 감시와 같은 방식)
            const discount = extractDiscount(text);
            for (const x of ranges) addRange(d, x, it, discount);
          } else {
            const body = await openArticle(it.link);
            if (body) examineBody(d, it, body, nameMatchers(forms, aliases), forms[0], text);
          }
        }
      }

      // 같은 행사의 다른 이름을 합친다 (언론사 수도 합쳐서 센다)
      const names = mergeDiscoveredNames([...raw.values()], aliases);

      // 2단계: 이름은 여러 곳이 보도했는데 날짜 합의가 없는 이름 → 다른 언론사 기사 본문을 더 열어 본다
      const known = knownNamesOf(src.brandId);
      let followNames = 0;
      let followOpened = 0;
      let followFound = 0;
      let followEnds = 0;
      let followSearches = 0;
      let followSearchHits = 0;
      const needy = [...names.values()]
        .filter((d) => d.publishers.size >= NEWS_MIN_PUBLISHERS && !hasConsensus(d))
        .sort((a, b) => b.publishers.size - a.publishers.size);
      for (const d of needy) {
        if (budget.discoverFollow >= DISCOVER_FOLLOW_PER_RUN) break;
        followNames++;
        const knownName = d.canon && matchKnownName(d.canon, known, aliases);
        const followForms = [...new Set(d.forms), ...(knownName ? [knownName.replace(/\s*[(（][^)）]*[)）]/g, "")] : [])];
        const queries = nameSearchVariants(followForms);
        const matchers = nameMatchers(followForms, aliases);
        // 이미 기간을 준 언론사·이번에 본 언론사는 건너뛴다 (같은 언론사는 한 표). 원문 링크를 먼저
        const counted = new Set([...d.groups.values()].flatMap((g) => [...g.publishers]));
        const tried = new Set<string>();
        // 원문 주소로 열 수 있는 기사가 적으면 "브랜드 + 이름"으로 한 번 더 검색해 원문 링크를 모은다
        const openable = (x: NewsItem) => articleOpenMode(x.link) === "plain" && bodies.get(x.link) === undefined && !counted.has(x.publisher);
        if (d.mentions.filter(openable).length < DISCOVER_FOLLOW_PER_NAME && budget.discoverSearch < DISCOVER_NAME_SEARCH_PER_RUN) {
          budget.discoverSearch++;
          followSearches++;
          // 기사에 가장 많이 나온 모양으로 검색 (연도 낱말은 빼서 지난 회차 기사가 덜 섞이게)
          const counts = new Map<string, number>();
          for (const f of d.forms) counts.set(f, (counts.get(f) ?? 0) + 1);
          const label = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
          try {
            const extra = await deps.news.search(norm(label).includes(norm(aliases[0])) ? label : `${aliases[0]} ${label}`);
            for (const x of extra) {
              if (isAggregator(x.publisher) || isCommunity(x.publisher) || isUgcItem(x) || d.mentions.some((m) => m.link === x.link)) continue;
              const age = diffDays(x.date, today);
              const hay = norm(`${x.title} ${x.description}`);
              if (age < 0 || age > NEWS_MAX_AGE_DAYS || !queries.some((q) => hay.includes(norm(q)))) continue;
              if (!mentions(hay, aliases)) continue;
              d.mentions.push(x);
              followSearchHits++;
            }
          } catch {
            // 추가 검색 실패는 무시 (기존 기사로 계속)
          }
        }
        const queue = [...d.mentions].sort((a, b) => Number(articleOpenMode(a.link) === "render") - Number(articleOpenMode(b.link) === "render"));
        let n = 0;
        for (const it of queue) {
          if (n >= DISCOVER_FOLLOW_PER_NAME || budget.discoverFollow >= DISCOVER_FOLLOW_PER_RUN || hasConsensus(d)) break;
          if (counted.has(it.publisher) || tried.has(it.publisher)) continue;
          let body = bodies.get(it.link);
          if (body === undefined) {
            const mode = articleOpenMode(it.link);
            if (!mode || (mode === "render" && budget.discoverRendered >= DISCOVER_FOLLOW_RENDERED_PER_RUN)) continue;
            try {
              if (!(await deps.fetcher.allowed(it.link))) {
                bodies.set(it.link, null);
                continue;
              }
              n++;
              followOpened++;
              budget.discoverFollow++;
              if (mode === "render") budget.discoverRendered++;
              body = await deps.fetcher.get(it.link, { render: mode === "render" });
            } catch {
              body = null; // 기사 하나 못 여는 건 무시
            }
            bodies.set(it.link, body);
          }
          tried.add(it.publisher);
          if (!body) continue;
          const found = examineBody(d, it, body, matchers, mostFrequent(d.forms) ?? d.forms[0], `${it.title}\n${it.description}`);
          if (found === "range") {
            followFound++;
            counted.add(it.publisher);
          } else if (found === "end") followEnds++;
        }
      }

      const stats =
        `기사 ${all.length}건` +
        (providers ? `(${providers})` : "") +
        (relayed ? ` (중계 사이트 ${relayed}건 제외)` : "") +
        (fromCommunity ? ` (커뮤니티 ${fromCommunity}건 제외)` : "") +
        ugcStats +
        ` → 브랜드 언급 ${items.length}건` +
        (articlesRead ? ` (본문 ${articlesRead}건 열람${rendered ? `, 그중 Google 링크 ${rendered}건 브라우저` : ""})` : "") +
        ` → 행사 이름 ${names.size}개` +
        (raw.size > names.size ? ` (비슷한 이름 ${raw.size - names.size}개 합침)` : "") +
        (followNames
          ? ` → 날짜 없는 이름 ${followNames}개` +
            (followSearches ? ` 이름 재검색 ${followSearches}회 (원문 기사 ${followSearchHits}건 추가)` : "") +
            ` 본문 추가 열람 ${followOpened}건 (기간 찾음 ${followFound}건${followEnds ? ` · 종료일만 ${followEnds}건` : ""})`
          : "") +
        diagText(countValues(diagByLink));
      discoverEvidence.push({ src, stats, names });
      await store.updateSource(src.id, { lastCheckedAt: now, lastHash: sha(items.map((i) => i.link).sort().join("|")), lastError: "" });
      return { status: "collected", found: names.size };

      /** 기사 원문 열기 (뉴스와 같은 제한: 감시 대상당 NEWS_MAX_ARTICLES, 그중 Google 링크는 NEWS_MAX_RENDERED) */
      async function openArticle(link: string): Promise<string | null> {
        const cached = bodies.get(link);
        if (cached !== undefined) return cached;
        const mode = articleOpenMode(link);
        const canOpen = mode === "plain" || (mode === "render" && rendered < NEWS_MAX_RENDERED);
        if (!canOpen || articlesRead >= NEWS_MAX_ARTICLES) return null;
        let body: string | null = null;
        try {
          if (await deps.fetcher.allowed(link)) {
            articlesRead++;
            if (mode === "render") rendered++;
            body = await deps.fetcher.get(link, { render: mode === "render" });
          }
        } catch {
          body = null; // 기사 하나 못 여는 건 무시
        }
        bodies.set(link, body);
        return body;
      }
    } catch (err) {
      return fail(src, err);
    }
  }

  /**
   * 새 행사 찾기 판정 (브랜드 + 행사 이름별로, 같은 브랜드의 모든 discover 증거를 합쳐서).
   * - 이름이 알려진 행사(과거 기록·패턴·감시 중인 이름)와 같으면 그 이름으로 부른다 (새 행사로 다시 찾지 않음)
   * - 같은 브랜드에 가까운 일정이 이미 있으면 → 근거로만 쓴다 (같은 행사면 뉴스처럼 유지·확정, 다르면 승인 대기). 중복 등록 없음
   * - 언론 NEWS_MIN_PUBLISHERS곳 이상 + 가장 많이 보도된 기간 → 등록 + 그 이름을 감시하는 뉴스 검색 추가
   * - 그 밖 → 관리자 승인 대기 ("새 행사 발견 (언론 N곳)" / "알려진 행사 'X' (언론 N곳)")
   * 이름마다 지난 일정이 같은 날짜 무렵 반복되면 꺼진 패턴으로 제안한다 (suggestPattern).
   */
  async function decideDiscover() {
    const brands = new Map<string, typeof discoverEvidence>();
    for (const ev of discoverEvidence) brands.set(ev.src.brandId, [...(brands.get(ev.src.brandId) ?? []), ev]);
    for (const [brandId, list] of brands) {
      const aliases = aliasesOf(brandId, list[0].src.query);
      // 같은 브랜드의 discover 증거를 같은 행사끼리 합친다
      const merged = mergeDiscoveredNames(
        list.flatMap((ev) => [...ev.names.values()]),
        aliases,
      );
      const known = knownNamesOf(brandId);

      let created = 0;
      let pending = 0;
      let existing = 0;
      let skipped = 0;
      const suggested: string[] = [];
      const labels: { name: string; n: number }[] = [];
      for (const d of merged.values()) {
        const canon = d.canon ?? canonicalName(mostFrequent(d.forms) ?? d.forms[0], aliases);
        const knownName = matchKnownName(canon, known, aliases);
        const name = knownName ?? mostFrequent(d.forms) ?? d.forms[0];
        const key = nameKey(name);
        labels.push({ name, n: d.publishers.size });
        /** 이 일정 제목이 같은 행사인지 (별칭·연도·계절 순서 무시) */
        const same = (title: string) => nameKey(title) === key || sameAsKnown(canon, title, aliases);
        const ranked = clusterRanges([...d.groups.values()].filter((g) => !g.endOnly));
        const trusted = (i: number) =>
          i === 0 && ranked[0].publishers.size >= NEWS_MIN_PUBLISHERS && (ranked[1]?.publishers.size ?? 0) < ranked[0].publishers.size;
        for (const [i, g] of ranked.entries()) {
          const n = g.publishers.size;
          const discount = mostFrequent(g.discounts);
          const x: Extracted = {
            title: name,
            start: g.start,
            end: g.end,
            snippet: `[${[...g.publishers].join(", ")}] ${g.first.item.title}`.slice(0, 200),
            hasKeyword: true,
            ...(discount ? { discount } : {}),
          };
          const reason = knownName ? `알려진 행사 '${knownName}' (언론 ${n}곳)` : `새 행사 발견 (언론 ${n}곳)`;
          const visible = events.filter((e) => !e.hidden);
          const related = visible.find(
            (e) => e.brandId === brandId && ((e.start <= x.end && e.end >= x.start) || Math.abs(diffDays(e.start, x.start)) <= 7),
          );
          if (related) {
            if (same(related.title)) {
              // 같은 행사의 일정: 뉴스 감시와 똑같이 유지·확정 (날짜가 다르면 승인 대기). 제목은 기존 일정 것을 쓴다
              const dec = classify({ ...x, title: related.title }, { brandId, official: trusted(i), today, existing: [related], untrustedReason: reason });
              const kind = await apply({ ...x, title: related.title }, dec, g.first.src, g.first.item.link, "news", g.latest);
              if (kind === "candidate") pending++;
              else if (kind === "skip") skipped++;
              else existing++;
            } else {
              // 이름이 다른 가까운 일정: 같은 행사를 다르게 부른 것인지, 바로 옆에 열리는 별개 행사인지 자동으로는 모른다.
              // 조용히 버리지 않고 승인 대기로 보낸다. 기존 일정과 연결하지 않으므로 승인하면 '새 일정'으로 등록되고
              // 기존 일정 제목을 덮어쓰지 않는다.
              const kind = await apply(
                x,
                { kind: "candidate", reason: `${knownName ? `알려진 행사 '${knownName}'` : "새 행사 발견"} · 기존 '${related.title}'과 기간이 가까움 (언론 ${n}곳)` },
                g.first.src,
                g.first.item.link,
                "news",
                g.latest,
              );
              if (kind === "candidate") pending++;
              existing++;
            }
            continue;
          }
          // 신고·취소 등으로 숨긴 같은 행사 일정은 되살리지 않는다
          if (events.some((e) => e.hidden && e.brandId === brandId && same(e.title) && near(e, x))) {
            skipped++;
            continue;
          }
          const dec = classify(x, { brandId, official: trusted(i), today, existing: [], untrustedReason: reason });
          const kind = await apply(x, dec, g.first.src, g.first.item.link, "news", g.latest);
          if (kind === "create") {
            created++;
            if (!knownName) summary.discovered.push({ brandId, name, start: x.start, end: x.end });
            await addTrackingSource(brandId, name, aliases, g.first.src.url);
          } else if (kind === "candidate") pending++;
          else skipped++;
        }
        // 종료일만 보도된 기간: 시작일을 모르므로 자동 등록하지 않고 승인 대기로만 보낸다.
        // 온전한 기간과 끝이 가까우면 같은 행사로 보고 따로 올리지 않는다
        const ends = [...d.groups.values()].filter((g) => g.endOnly).sort((a, b) => b.publishers.size - a.publishers.size || a.end.localeCompare(b.end));
        const shown: string[] = ranked.map((g) => g.end);
        for (const g of ends) {
          if (shown.some((e) => Math.abs(diffDays(e, g.end)) <= NEAR_RANGE_DAYS)) continue;
          shown.push(g.end);
          const n = g.publishers.size;
          const x: Extracted = {
            title: name,
            start: g.start,
            end: g.end,
            snippet: `[${[...g.publishers].join(", ")}] ${g.first.item.title}`.slice(0, 200),
            hasKeyword: true,
          };
          // 이미 있는 같은 브랜드 일정과 겹치면 근거로만 센다 (시작일을 모르니 기존 일정을 고치지 않음)
          if (events.some((e) => !e.hidden && e.brandId === brandId && e.start <= x.end && e.end >= x.start)) {
            existing++;
            continue;
          }
          if (events.some((e) => e.hidden && e.brandId === brandId && same(e.title) && e.start <= x.end && e.end >= x.start)) {
            skipped++;
            continue;
          }
          const reason =
            `${knownName ? `알려진 행사 '${knownName}'` : "새 행사 발견"} · 종료일만 보도 ` +
            `(${x.end.slice(5).replace("-", "/")}까지, 시작일은 기사 날짜로 둠, 언론 ${n}곳)`;
          const kind = await apply(x, { kind: "candidate", reason }, g.first.src, g.first.item.link, "news", g.latest);
          if (kind === "candidate") pending++;
        }
        if (await suggestPattern(brandId, name)) suggested.push(name);
      }

      const top = labels
        .sort((a, b) => b.n - a.n)
        .slice(0, 3)
        .map((l) => `${l.name} ${l.n}곳`)
        .join(", ");
      const verdict =
        (top ? ` (${top}${merged.size > 3 ? ", …" : ""})` : "") +
        ` → 등록 ${created} · 대기 ${pending} · 기존 일정 근거 ${existing}` +
        (skipped ? ` · 제외 ${skipped}` : "") +
        (suggested.length ? ` · 반복 패턴 제안 ${suggested.join(", ")}` : "");
      for (const ev of list) await store.updateSource(ev.src.id, { lastChangedAt: now, lastResult: `${ev.stats}${verdict}` });
    }
  }

  /** 새로 등록한 행사 이름을 감시하는 뉴스 검색 추가 (같은 행사를 이미 감시하면 그대로) */
  async function addTrackingSource(brandId: string, name: string, aliases: string[], url: string) {
    // 띄어쓰기가 있거나 짧은 이름은 흔한 말일 수 있어 브랜드 이름을 붙인다
    const query = /\s/.test(name) || name.length < 4 ? `${aliases[0]} ${name}` : name;
    const have = (await store.allSources()).some(
      (s) =>
        s.brandId === brandId &&
        s.kind !== "discover" &&
        s.kind !== "community" &&
        (nameKey(eventNameOf(s)) === nameKey(name) || nameKey(s.query ?? "") === nameKey(query) || sameAsKnown(name, eventNameOf(s), aliases)),
    );
    if (have) return;
    await store.addSource({ brandId, kind: "news", url, query, eventName: name, official: false, enabled: true });
  }

  /**
   * 커뮤니티 게시판 단서 모으기 (판정은 decideCommunity).
   * - robots.txt가 막으면 읽지 않는다 ("robots.txt 차단"). 봇 확인 페이지는 우회하지 않고 오류로 남긴다
   * - 글 제목·날짜·주소만 본다. 30일 넘은 글, 지난 행사·결과를 말하는 글(PAST_REF)은 버린다
   * - 제목에 브랜드 이름 + (알려진 행사 이름 또는 제목에서 찾은 행사 이름)이 있어야 단서로 본다
   * - 글 속 링크가 그 브랜드 공식몰의 행사 페이지면 열어서 기간을 읽는다 (공식 근거)
   */
  async function collectCommunity(src: Source): Promise<{ status: string; found?: number }> {
    try {
      const site = src.site?.trim() || hostOf(src.url) || "커뮤니티";
      if (!(await deps.fetcher.allowed(src.url))) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "robots.txt 차단 (수집하지 않음)" });
        return { status: "robots-blocked" };
      }
      // 브라우저로 열지 않는다 (커뮤니티는 단서용, 봇 차단을 우회하지 않음)
      const body = await deps.fetcher.get(src.url);
      if (isChallengePage(body)) throw new Error("봇 확인 페이지(Cloudflare 등)가 나옴 → 우회하지 않음");
      const posts = parseCommunityBoard(body, src.url, today, src.postPattern);
      if (!posts.length) {
        await store.updateSource(src.id, { lastCheckedAt: now, lastError: "글 0개 (주소·형식 확인 필요)", lastResult: "" });
        return { status: "empty" };
      }
      let old = 0;
      let past = 0;
      const signals: CommunitySignal[] = [];
      const matchedPosts: { p: (typeof posts)[number]; s: CommunitySignal[] }[] = [];
      for (const p of posts) {
        // 날짜를 못 읽은 목록 글은 첫 화면(최근 글)으로 본다
        const date = p.date || today;
        const age = diffDays(date, today);
        if (age < -1 || age > COMMUNITY_MAX_AGE_DAYS) {
          old++;
          continue;
        }
        if (PAST_REF.test(p.title)) {
          past++;
          continue;
        }
        const found = matchCommunityPost(p.title).map((m) => ({
          src,
          site,
          brandId: m.brandId,
          name: m.name,
          link: p.link,
          title: p.title.slice(0, 120),
          date,
          ranges: extractEvents(p.title, today, { refDate: date })
            .filter((x) => !x.cancelled && x.end >= today && diffDays(x.start, x.end) <= 60)
            .map((x) => ({ start: x.start, end: x.end })),
          official: [],
        }));
        if (!found.length) continue;
        signals.push(...found);
        matchedPosts.push({ p, s: found });
      }

      // 글 속 공식몰 행사 링크 → 열어서 기간 읽기
      let postsOpened = 0;
      let officialOpened = 0;
      let officialDated = 0;
      for (const { p, s } of matchedPosts) {
        let links = p.outbound;
        if (!links.length && postsOpened < COMMUNITY_MAX_POSTS_OPENED) {
          try {
            if (await deps.fetcher.allowed(p.link)) {
              postsOpened++;
              const html = await deps.fetcher.get(p.link);
              // 글에서는 링크만 꺼내고 본문은 버린다
              if (!isChallengePage(html)) links = postOutboundLinks(html, p.link);
            }
          } catch {
            // 글 하나 못 여는 건 무시
          }
        }
        for (const sig of s) {
          const r = await readOfficialLinks(sig, links, COMMUNITY_MAX_OFFICIAL_PER_SOURCE - officialOpened);
          officialOpened += r.opened;
          officialDated += r.dated;
        }
      }

      const stats =
        `글 ${posts.length}개 → 최근 ${posts.length - old}개` +
        (past ? ` (지난 행사·결과 글 ${past}개 제외)` : "") +
        ` → 브랜드·행사 일치 ${matchedPosts.length}건` +
        (postsOpened ? ` (글 ${postsOpened}개 열어 링크 확인)` : "") +
        (officialOpened ? ` → 공식몰 링크 ${officialOpened}건 열람 (기간 찾음 ${officialDated}건)` : "");
      communityEvidence.push({ src, stats, signals });
      await store.updateSource(src.id, {
        lastCheckedAt: now,
        lastHash: sha(posts.map((p) => p.link).sort().join("|")),
        lastError: "",
        lastResult: stats,
      });
      return { status: "collected", found: signals.length };
    } catch (err) {
      return fail(src, err);
    }
  }

  /**
   * 단서 글 속 링크 중 그 브랜드 공식몰 행사 페이지를 열어 기간을 읽는다 (sig.official에 공식 근거로 담는다).
   * limit: 이 감시 대상에서 더 열 수 있는 수. 실행 전체 상한은 COMMUNITY_MAX_OFFICIAL_PER_RUN
   */
  async function readOfficialLinks(sig: CommunitySignal, links: string[], limit: number): Promise<{ opened: number; dated: number }> {
    let opened = 0;
    let dated = 0;
    for (const u of [...new Set(links)].filter((l) => isOfficialEventLink(l, sig.brandId))) {
      if (opened >= limit || budget.communityOfficial >= COMMUNITY_MAX_OFFICIAL_PER_RUN) break;
      if (officialSeen.has(u)) continue;
      officialSeen.add(u);
      try {
        if (!(await deps.fetcher.allowed(u))) continue;
        opened++;
        budget.communityOfficial++;
        const found = extractEvents(htmlToText(await deps.fetcher.get(u)), today).filter(
          (x) => !x.cancelled && x.end >= today && diffDays(x.start, x.end) <= 60,
        );
        // 페이지에 여러 행사가 있으면 이 행사 이름이 나온 기간만. 기간이 하나뿐이고 세일 말이 있으면 그것
        const variants = nameSearchVariants([sig.name]).map(norm);
        const has = (s: string) => variants.some((v) => norm(s).includes(v));
        const named = found.filter((x) => has(`${x.title} ${x.snippet}`));
        // 이름이 제목(윗줄)으로만 걸린 기간이 여럿이면 날짜 줄에 이름이 있는 것, 없으면 페이지 첫 기간만 (보통 본행사 기간)
        const ownLine = named.filter((x) => has(x.snippet));
        const picked = ownLine.length ? ownLine : named.length ? named.slice(0, 1) : found.length === 1 && found[0].hasKeyword ? found : [];
        for (const x of picked) sig.official.push({ x: { ...x, title: sig.name, hasKeyword: true }, url: u });
        if (picked.length) dated++;
      } catch {
        // 공식 페이지 하나 못 여는 건 무시
      }
    }
    return { opened, dated };
  }

  /**
   * 검색 결과의 블로그·카페 글(UGC)을 커뮤니티 단서로 넘긴다 (판정은 decideCommunity). 언론 합의에는 세지 않는다.
   * - 제목·요약·주소·날짜만 쓴다. 본문은 저장하지 않는다
   * - 30일 넘은 글, 지난 행사·결과 글(PAST_REF)은 버린다
   * - 글 주소 자체가 브랜드 공식몰 행사 페이지면(웹 검색 결과) 열어서 기간을 읽는다 (공식 근거)
   * - 블로그·웹 글은 실행 전체 UGC_MAX_POSTS_OPENED_PER_RUN개까지 열어 글 속 공식몰 행사 링크만 꺼낸다 (카페는 열지 않음)
   * match: 글 하나 → 브랜드·행사 이름 (없으면 단서 아님). 진단 문구를 돌려준다
   */
  async function collectUgc(src: Source, ugc: NewsItem[], match: (it: NewsItem) => { brandId: string; name: string }[]): Promise<string> {
    if (!ugc.length) return "";
    const signals: CommunitySignal[] = [];
    let opened = 0;
    let officialOpened = 0;
    let officialDated = 0;
    for (const it of ugc) {
      const age = diffDays(it.date, today);
      if (age < -1 || age > COMMUNITY_MAX_AGE_DAYS || PAST_REF.test(it.title)) continue;
      const found = match(it);
      if (!found.length) continue;
      const ranges = extractEvents(`${it.title}\n${it.description}`, today, { refDate: it.date })
        .filter((x) => !x.cancelled && x.end >= today && diffDays(x.start, x.end) <= 60)
        .map((x) => ({ start: x.start, end: x.end }));
      const sigs: CommunitySignal[] = found.map((m) => ({
        src,
        site: it.channel ?? "웹",
        brandId: m.brandId,
        name: m.name,
        link: it.link,
        title: it.title.slice(0, 120),
        date: it.date,
        ranges,
        official: [],
        author: it.publisher,
      }));
      signals.push(...sigs);
      let links = ugcLinks.get(it.link);
      if (!links) {
        links = [it.link];
        const selfOfficial = sigs.some((sig) => isOfficialEventLink(it.link, sig.brandId));
        if (!selfOfficial && it.channel !== "카페" && budget.ugcPosts < UGC_MAX_POSTS_OPENED_PER_RUN) {
          try {
            if (await deps.fetcher.allowed(it.link)) {
              budget.ugcPosts++;
              opened++;
              const html = await deps.fetcher.get(it.link);
              // 글에서는 링크만 꺼내고 본문은 버린다
              if (!isChallengePage(html)) links = [it.link, ...postOutboundLinks(html, it.link)];
            }
          } catch {
            // 글 하나 못 여는 건 무시
          }
        }
        ugcLinks.set(it.link, links);
      }
      for (const sig of sigs) {
        const r = await readOfficialLinks(sig, links, COMMUNITY_MAX_OFFICIAL_PER_SOURCE - officialOpened);
        officialOpened += r.opened;
        officialDated += r.dated;
      }
    }
    if (signals.length) communityEvidence.push({ src, stats: "", signals, viaSearch: true });
    return (
      ` (블로그·카페 ${ugc.length}건 단서` +
      (signals.length ? ` → 일치 ${new Set(signals.map((x) => x.link)).size}건` : "") +
      (opened ? `, 글 ${opened}개 열어 링크 확인` : "") +
      (officialOpened ? `, 공식몰 링크 ${officialOpened}건 열람 (기간 찾음 ${officialDated}건)` : "") +
      ")"
    );
  }

  /** 커뮤니티 글 제목 → 브랜드·행사 이름 (제목에 브랜드 이름이 있어야 함) */
  function matchCommunityPost(title: string): { brandId: string; name: string }[] {
    const out: { brandId: string; name: string }[] = [];
    const t = norm(title);
    for (const b of BRANDS) {
      const aliases = aliasesOf(b.id);
      if (!aliases.some((a) => t.includes(norm(a)))) continue;
      // 알려진 행사 이름(별칭 포함)이 제목에 있으면 그것 (가장 긴 것)
      const hits = knownNamesOf(b.id).filter((k) =>
        nameSearchVariants([k.replace(/\s*[(（][^)）]*[)）]/g, ""), ...[...k.matchAll(/[(（]([^)）]+)[)）]/g)].map((m) => m[1])])
          .map(norm)
          .some((v) => v.length >= 3 && t.includes(v)),
      );
      if (hits.length) {
        out.push({ brandId: b.id, name: hits.sort((a, c) => c.length - a.length)[0] });
        continue;
      }
      // 핫딜 제목은 "[G마켓] 끝장세일 …"처럼 쇼핑몰을 대괄호로 감싸므로 괄호를 지우고 찾는다
      for (const n of extractSaleNames(title.replace(/[[\]【】()]/g, " "), aliases)) {
        // 핫딜 글은 상품 하나의 "노트북 특가"가 대부분이라, 행사로 보이는 말로 끝나는 이름만 단서로 본다
        if (!COMMUNITY_EVENT_NAME.test(n.name)) continue;
        if (!out.some((o) => o.brandId === b.id && nameKey(o.name) === nameKey(n.name))) out.push({ brandId: b.id, name: n.name });
      }
    }
    return out;
  }

  /**
   * 커뮤니티 단서 판정 (브랜드 + 같은 행사끼리, 여러 게시판을 합쳐서). 커뮤니티 글은 혼자서 확정하지 않는다.
   * - 글 속 공식몰 행사 페이지에서 기간을 읽었으면 → 공식 근거(basis "page")로 기존 규칙대로 등록·확정
   * - 그 밖에는 서로 다른 글 COMMUNITY_MIN_POSTS개 이상일 때만 승인 대기 ("커뮤니티 단서 · 뽐뿌 2건").
   *   제목에 기간이 있으면 그 기간으로, 없으면 같은 행사의 예상 일정 무렵 글이면 그 예상 일정을 확인해 달라고 올린다.
   *   이미 확정된 같은 행사 일정이 있으면 아무것도 하지 않는다.
   * 예상(expected)으로 바로 넣지 않는 이유: 예상 일정은 과거 주기에서 계산한 날짜라는 뜻이고 달력에 공개된다.
   * 확인 안 된 커뮤니티 글의 날짜를 공개하지 않도록 사람 확인(승인 대기)을 거친다.
   */
  async function decideCommunity() {
    if (!communityEvidence.length) return;
    const all = communityEvidence.flatMap((e) => e.signals);
    let createdN = 0;
    let confirmedN = 0;
    let pendingN = 0;
    let knownN = 0;
    let weakN = 0;
    let undatedN = 0;
    const labels: string[] = [];
    for (const brandId of [...new Set(all.map((s) => s.brandId))]) {
      const aliases = aliasesOf(brandId);
      const groups = groupSameSales(
        all.filter((s) => s.brandId === brandId).map((s) => ({ ...s, weight: 1 })),
        aliases,
      );
      for (const { canon, members } of groups) {
        const knownName = matchKnownName(canon, knownNamesOf(brandId), aliases);
        const name = knownName ?? mostFrequent(members.map((m) => m.name)) ?? members[0].name;
        const same = (title: string) => nameKey(title) === nameKey(name) || sameAsKnown(canon, title, aliases) || sameAsKnown(title, name, aliases);
        // 같은 글, 같은 블로그·카페의 글 여러 개는 한 건으로 센다
        const posts = [...new Map([...new Map(members.map((m) => [m.link, m])).values()].map((m) => [m.author ?? m.link, m])).values()];
        const bySite = new Map<string, number>();
        for (const p of posts) bySite.set(p.site, (bySite.get(p.site) ?? 0) + 1);
        const reason = `커뮤니티 단서 · ${[...bySite].map(([s, n]) => `${s} ${n}건`).join(", ")}`;
        labels.push(`${BRAND_BY_ID[brandId]?.name ?? brandId} ${name} ${posts.length}건`);

        // 1) 공식몰 페이지에서 읽은 기간: 공식 근거로 기존 규칙대로
        const official = [...new Map(members.flatMap((m) => m.official).map((o) => [`${o.x.start}|${o.x.end}`, o])).values()];
        if (official.length) {
          const pseudo: Source = { ...members[0].src, brandId, official: true };
          for (const o of official) {
            const x: Extracted = { ...o.x, title: name, snippet: o.x.snippet };
            const kind = await apply(x, classify(x, { brandId, official: true, today, existing: events }), pseudo, o.url, "page");
            if (kind === "create") createdN++;
            else if (kind === "confirm") confirmedN++;
            else if (kind === "candidate") pendingN++;
            else knownN++;
          }
          continue;
        }

        // 2) 커뮤니티 글만 있음: 혼자서는 확정하지 않는다
        if (posts.length < COMMUNITY_MIN_POSTS) {
          weakN++;
          continue;
        }
        const pseudo: Source = { ...members[0].src, brandId, official: false };
        const rangeGroups = clusterRanges(
          [...posts
            .flatMap((p) => p.ranges.map((r) => ({ ...r, p })))
            .reduce((m, { start, end, p }) => {
              const k = `${start}|${end}`;
              const g = m.get(k) ?? { start, end, publishers: new Set<string>(), first: p };
              g.publishers.add(p.author ?? p.link);
              return m.set(k, g);
            }, new Map<string, RangeGroup<CommunitySignal>>())
            .values()],
        );
        const top = rangeGroups[0];
        const latestPost = posts.reduce((a, b) => (b.date > a.date ? b : a));
        if (top) {
          const related = events.find(
            (e) => !e.hidden && e.brandId === brandId && ((e.start <= top.end && e.end >= top.start) || Math.abs(diffDays(e.start, top.start)) <= 7),
          );
          if (related && related.status === "confirmed" && same(related.title)) {
            knownN++; // 이미 확정된 같은 행사
            continue;
          }
          const x: Extracted = {
            title: name,
            start: top.start,
            end: top.end,
            snippet: `[커뮤니티 ${top.first.site}] ${top.first.title}`.slice(0, 200),
            hasKeyword: true,
          };
          const linked = related && related.status === "expected" && same(related.title) ? related : undefined;
          const why = linked
            ? `${reason} · 예상 일정 확인`
            : related
              ? `${reason} · 기존 '${related.title}'과 기간이 가까움`
              : reason;
          const kind = await apply(x, { kind: "candidate", reason: why, ...(linked ? { relatedEventId: linked.id } : {}) }, pseudo, top.first.link, "news");
          if (kind === "candidate") pendingN++;
          continue;
        }
        // 날짜 없는 단서: 같은 행사의 예상 일정 무렵(시작 14일 전 ~ 끝난 뒤 3일)에 나온 글이면 그 일정을 확인해 달라고 올린다
        const expected = events.find(
          (e) =>
            !e.hidden &&
            e.brandId === brandId &&
            e.status === "expected" &&
            e.end >= today &&
            same(e.title) &&
            diffDays(latestPost.date, e.start) <= 14 &&
            diffDays(e.end, latestPost.date) <= 3,
        );
        if (expected) {
          const x: Extracted = {
            title: expected.title,
            start: expected.start,
            end: expected.end,
            snippet: `[커뮤니티 ${latestPost.site}] ${latestPost.title}`.slice(0, 200),
            hasKeyword: true,
          };
          const kind = await apply(
            x,
            { kind: "candidate", reason: `${reason} · 예상 일정 무렵 언급 (글에 날짜 없음)`, relatedEventId: expected.id },
            pseudo,
            latestPost.link,
            "news",
          );
          if (kind === "candidate") pendingN++;
        } else undatedN++;
      }
    }
    const verdict =
      ` → 전체 단서 ${labels.length}개` +
      (labels.length ? ` (${labels.slice(0, 3).join(", ")}${labels.length > 3 ? ", …" : ""})` : "") +
      ` → 공식몰 근거 등록 ${createdN} · 확정 ${confirmedN} · 대기 ${pendingN}` +
      (knownN ? ` · 기존 일정 ${knownN}` : "") +
      (weakN ? ` · 글 1건뿐 ${weakN}` : "") +
      (undatedN ? ` · 날짜 없음 ${undatedN}` : "");
    for (const ev of communityEvidence) {
      if (!ev.viaSearch) await store.updateSource(ev.src.id, { lastChangedAt: now, lastResult: `${ev.stats}${verdict}` });
    }
  }

  /**
   * 같은 이름의 일정이 서로 다른 달에 2번 이상, 매월 비슷한 날(±RECUR_DAY_TOLERANCE)에 열렸으면
   * 꺼진 반복 패턴으로 제안한다 (브랜드+이름당 한 번. 관리자가 지워도 다시 만들지 않음).
   */
  async function suggestPattern(brandId: string, name: string): Promise<boolean> {
    const key = nameKey(name);
    const byMonth = new Map<string, SaleEvent>();
    for (const e of events) {
      if (e.brandId !== brandId || e.sample || e.origin === "pattern" || e.hidden || nameKey(e.title) !== key) continue;
      const ym = e.start.slice(0, 7);
      if (!byMonth.has(ym)) byMonth.set(ym, e);
    }
    if (byMonth.size < 2) return false;
    const occ = [...byMonth.values()];
    const mid = median(occ.map((e) => Number(e.start.slice(8, 10))));
    const close = occ.filter((e) => Math.abs(Number(e.start.slice(8, 10)) - mid) <= RECUR_DAY_TOLERANCE);
    if (close.length < 2) return false;

    const mark = `suggested-pattern:${brandId}|${key}`;
    const applied = await store.appliedDefaults();
    if (applied.includes(mark)) return false;
    const patterns = await store.allPatterns();
    if (!patterns.some((p) => p.brandId === brandId && nameKey(p.title) === key)) {
      const latest = close.reduce((a, b) => (b.start > a.start ? b : a));
      const p: Omit<Pattern, "id"> = {
        brandId,
        title: name,
        months: [...new Set(close.map((e) => Number(e.start.slice(5, 7))))].sort((a, b) => a - b),
        startDay: median(close.map((e) => Number(e.start.slice(8, 10)))),
        days: median(close.map((e) => diffDays(e.start, e.end) + 1)),
        enabled: false,
        sourceUrl: latest.sourceUrl,
        suggested: true,
      };
      await store.addPattern(p);
      summary.suggestedPatterns.push(`${brandId}|${name}`);
    }
    await store.setAppliedDefaults([...applied, mark].sort());
    return summary.suggestedPatterns.includes(`${brandId}|${name}`);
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
