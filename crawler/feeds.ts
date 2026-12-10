/**
 * 언론사 RSS 검색원: 주요 언론사의 경제·산업 섹션 RSS와 보도자료 배포 서비스 RSS를 실행마다 한 번 받아 두고,
 * 검색어(브랜드 이름은 별칭까지)가 제목·요약에 있는 글만 돌려준다.
 * - 원문 기사 주소를 주므로 본문을 그냥(plain) 열 수 있다 (Google 뉴스 링크와 달리 robots.txt에 막히지 않음)
 * - 피드는 수집기의 Fetcher로 받는다 (robots.txt 준수, 공인 주소 확인, EUC-KR 등 문자 집합 처리)
 * - 피드 하나가 실패해도 나머지로 계속한다. 피드별 글 수·오류는 status()로 실행 기록(last-run.json)에 남긴다
 *
 * 보도자료(뉴스와이어 등)는 브랜드가 직접 낸 글일 수 있어 강한 단서지만, 언론 합의에서는 배포 사이트를 언론사 한 곳으로만 센다
 * (보도자료 하나만으로 자동 등록되지 않게. 같은 보도자료를 다른 언론사가 받아 쓰면 그 언론사는 따로 센다).
 */
import { BRANDS } from "../src/data/brands";
import type { Fetcher } from "./fetch";
import { parseFeed, type NewsItem, type NewsSearch } from "./news";

export interface PublisherFeed {
  /** 진단 표시 이름 */
  name: string;
  url: string;
  /** false면 받지 않는다 (주소가 바뀌었거나 막힌 피드를 끄는 스위치) */
  enabled: boolean;
  /**
   * 주소를 확실히 아는지. false = 확인 필요 (이 환경에서 직접 열어 보지 못함).
   * 첫 Actions 실행의 last-run.json "feeds"에서 글 수가 0이거나 오류면 enabled를 false로 바꾸거나 주소를 고친다
   */
  verified: boolean;
  /** 보도자료 배포 서비스 (진단 표시용: 채널 "보도자료") */
  release?: boolean;
}

/**
 * 기본 피드 목록. 경제·산업(유통) 섹션 위주. 새 피드는 여기 한 줄 추가.
 * verified: true = 널리 알려진 공개 RSS 주소, false = 주소가 맞는지 첫 실행에서 확인 필요
 */
export const PUBLISHER_FEEDS: PublisherFeed[] = [
  { name: "연합뉴스 경제", url: "https://www.yna.co.kr/rss/economy.xml", enabled: true, verified: true },
  { name: "연합뉴스 산업", url: "https://www.yna.co.kr/rss/industry.xml", enabled: true, verified: true },
  { name: "동아일보 경제", url: "https://rss.donga.com/economy.xml", enabled: true, verified: true },
  { name: "한겨레 경제", url: "https://www.hani.co.kr/rss/economy/", enabled: false, verified: false }, // 2026-12-10 실행: 글 0개
  { name: "경향신문 경제", url: "https://www.khan.co.kr/rss/rssdata/economy_news.xml", enabled: true, verified: true },
  { name: "조선일보 경제", url: "https://www.chosun.com/arc/outboundfeeds/rss/category/economy/?outputType=xml", enabled: true, verified: true },
  { name: "한국경제 경제", url: "https://www.hankyung.com/feed/economy", enabled: true, verified: true },
  { name: "SBS 경제", url: "https://news.sbs.co.kr/news/SectionRssFeed.do?sectionId=02&plink=RSSREADER", enabled: true, verified: true },
  // ── 확인 필요 ──
  { name: "한국경제 산업", url: "https://www.hankyung.com/feed/industry", enabled: false, verified: false }, // 2026-12-10 실행: HTTP 404
  { name: "매일경제 경제", url: "https://www.mk.co.kr/rss/30100041/", enabled: true, verified: true },
  { name: "매일경제 기업", url: "https://www.mk.co.kr/rss/50100032/", enabled: true, verified: true },
  { name: "뉴시스 경제", url: "https://www.newsis.com/RSS/economy.xml", enabled: true, verified: true },
  { name: "전자신문 전체", url: "https://rss.etnews.com/Section901.xml", enabled: true, verified: true },
  { name: "뉴스와이어 보도자료", url: "https://api.newswire.co.kr/rss/all", enabled: true, verified: true, release: true },
];

/** 피드별 결과 (실행 기록용) */
export interface FeedStat {
  name: string;
  url: string;
  count: number;
  error?: string;
}

/** 검색어에서 빼는 흔한 말 (discover 검색어 "G마켓 할인 행사" → "G마켓") */
const GENERIC = new Set(["할인", "행사", "할인행사", "세일", "이벤트", "특가"]);
const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * 검색어 → 낱말 묶음. 낱말마다 같은 뜻의 다른 표기(브랜드 별칭)를 함께 둔다.
 * 예: "G마켓 할인 행사" → [["g마켓", "지마켓", "gmarket"]]
 */
export function queryTerms(query: string): string[][] {
  const words = query.split(/\s+/).filter((w) => w && !GENERIC.has(w));
  const terms = words.map((w) => {
    const brand = BRANDS.find((b) => [b.name, ...(b.aliases ?? [])].some((a) => norm(a) === norm(w)));
    const alts = brand ? [w, brand.name, ...(brand.aliases ?? [])] : [w];
    return [...new Set(alts.map(norm).filter((a) => a.length >= 2))];
  });
  const kept = terms.filter((t) => t.length);
  return kept.length ? kept : [[norm(query)]];
}

/** 글이 검색어의 모든 낱말(별칭 중 하나)을 담는지 */
export function matchesQuery(it: Pick<NewsItem, "title" | "description">, terms: string[][]): boolean {
  const hay = norm(`${it.title} ${it.description}`);
  return terms.every((alts) => alts.some((a) => hay.includes(a)));
}

/** 피드 글의 언론사 = 글 주소 도메인 (rss.donga.com 같은 피드 전용 도메인 대신 donga.com 기사 주소로 센다) */
function withArticleHost(it: NewsItem, release: boolean): NewsItem {
  let publisher = it.publisher;
  try {
    publisher = new URL(it.link).hostname.replace(/^www\./, "");
  } catch {}
  return { ...it, publisher, kind: "press", ...(release ? { channel: "보도자료" } : {}) };
}

export type FeedNews = NewsSearch & { status(): FeedStat[] };

/** 피드 받기 전체 시간 상한. 넘으면 그때까지 받은 피드만 쓰고 나머지는 "시간 초과"로 남긴다 (감시 대상당 시간 제한 안에서) */
export const FEED_LOAD_TIMEOUT_MS = 45_000;

/** 언론사 RSS 검색원. 피드는 첫 검색 때 한 번만 받는다 (이 인스턴스 = 한 번의 실행) */
export function publisherFeeds(fetcher: Fetcher, feeds: PublisherFeed[] = PUBLISHER_FEEDS, loadTimeoutMs = FEED_LOAD_TIMEOUT_MS): FeedNews {
  const active = feeds.filter((f) => f.enabled);
  const stats: FeedStat[] = active.map((f) => ({ name: f.name, url: f.url, count: 0 }));
  let loaded: Promise<NewsItem[]> | undefined;
  const load = async (): Promise<NewsItem[]> => {
    const done = new Array<NewsItem[] | undefined>(active.length);
    const all = Promise.all(
      active.map(async (f, i): Promise<NewsItem[]> => {
        try {
          if (!(await fetcher.allowed(f.url))) throw new Error("robots.txt가 막음");
          const items = parseFeed(await fetcher.get(f.url), f.url).map((it) => withArticleHost(it, Boolean(f.release)));
          stats[i].count = items.length;
          if (!items.length) stats[i].error = "글 0개 (주소·형식 확인 필요)";
          done[i] = items;
          return items;
        } catch (err) {
          stats[i].error = (err instanceof Error ? err.message : String(err)).slice(0, 120);
          done[i] = [];
          return [];
        }
      }),
    );
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeout = new Promise<"timeout">((r) => (timer = setTimeout(() => r("timeout"), loadTimeoutMs)));
    const res = await Promise.race([all, timeout]).finally(() => clearTimeout(timer));
    if (res !== "timeout") return res.flat();
    all.catch(() => {});
    active.forEach((_, i) => {
      if (done[i] === undefined) stats[i].error = `시간 초과 (${Math.round(loadTimeoutMs / 1000)}초)`;
    });
    return done.flatMap((x) => x ?? []);
  };
  return {
    name: "언론사 RSS",
    async search(query) {
      loaded ??= load();
      const items = await loaded;
      if (active.length && stats.every((s) => s.error)) throw new Error("언론사 RSS 피드를 하나도 못 받음");
      const terms = queryTerms(query);
      return items.filter((it) => matchesQuery(it, terms));
    },
    status: () => stats.map((s) => ({ ...s })),
  };
}
