import * as cheerio from "cheerio";
import { USER_AGENT } from "./fetch";
import { fetchWithRetry } from "./http";

export interface NewsItem {
  title: string;
  /** 요약(있을 때). 제목과 함께 날짜를 찾는 데 쓴다 */
  description: string;
  link: string;
  publisher: string;
  /** 기사 날짜 (YYYY-MM-DD, KST) */
  date: string;
}

/** 검색원별 결과: 건수 또는 실패 사유 */
export interface ProviderStat {
  name: string;
  count: number;
  error?: string;
}

export interface NewsSearchResult {
  items: NewsItem[];
  stats: ProviderStat[];
}

export interface NewsSearch {
  /** 표시용 이름 (진단 문구에 쓴다) */
  name?: string;
  search(query: string): Promise<NewsItem[]>;
  /** 검색원별 건수·실패까지 알려주는 검색 (combineNews가 제공) */
  searchDetailed?(query: string): Promise<NewsSearchResult>;
}

/** 재시도·호스트 간격을 적용한 GET. HTTP 오류는 `${name} HTTP 상태`로 던진다 */
async function getText(name: string, url: string, headers: Record<string, string>): Promise<Response> {
  const res = await fetchWithRetry(url, { headers }, 20_000);
  if (!res.ok) throw new Error(`${name} HTTP ${res.status}`);
  return res;
}

/** 진단용 한 줄: "Google 50·Bing 11, 실패: Bing HTTP 429" */
export function describeStats(stats: ProviderStat[]): string {
  const ok = stats.filter((s) => !s.error).map((s) => `${s.name} ${s.count}`);
  const failed = stats.filter((s) => s.error).map((s) => (s.error!.startsWith(s.name) ? s.error! : `${s.name} ${s.error}`));
  return [ok.join("·"), failed.length ? `실패: ${failed.join(", ")}` : ""].filter(Boolean).join(", ");
}

const kstDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);
const stripTags = (s: string) =>
  cheerio
    .load(`<x>${s}</x>`)("x")
    .text()
    .replace(/\s+/g, " ")
    .trim();

/** Google 뉴스 RSS. 키가 필요 없지만 요약이 없어 제목만 쓴다. */
export function parseGoogleNewsRss(xml: string): NewsItem[] {
  const $ = cheerio.load(xml, { xml: true });
  return $("item")
    .toArray()
    .map((el) => {
      const it = $(el);
      const name = it.find("source").text().trim();
      let title = it.find("title").text().trim();
      // 제목 끝의 " - 언론사" 제거
      if (name && title.endsWith(` - ${name}`)) title = title.slice(0, -(name.length + 3));
      // 언론사는 도메인으로 통일 (네이버 결과와 같은 언론사를 한 곳으로 세기 위해)
      let publisher = name;
      try {
        publisher = new URL(it.find("source").attr("url") ?? "").hostname.replace(/^www\./, "");
      } catch {}
      const pub = new Date(it.find("pubDate").text());
      return { title, description: "", link: it.find("link").text().trim(), publisher, date: isNaN(+pub) ? "" : kstDate(pub) };
    })
    .filter((x) => x.title && x.date && x.publisher);
}

export const googleNews: NewsSearch = {
  name: "Google",
  async search(query) {
    const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=ko&gl=KR&ceid=KR:ko`;
    const res = await getText("Google", url, { "User-Agent": USER_AGENT });
    return parseGoogleNewsRss(await res.text());
  },
};

/**
 * 일반 RSS/Atom 피드 (커뮤니티 게시판, 블로그, 보도자료 등).
 * 같은 피드에서 나온 글은 한 출처로 센다 (publisher = 피드 사이트 도메인).
 */
export function parseFeed(xml: string, feedUrl: string): NewsItem[] {
  const $ = cheerio.load(xml, { xml: true });
  let publisher = "";
  try {
    publisher = new URL(feedUrl).hostname.replace(/^www\./, "");
  } catch {}
  const entries = $("item").length ? $("item").toArray() : $("entry").toArray();
  return entries
    .map((el) => {
      const it = $(el);
      const link = it.find("link").attr("href") ?? it.find("link").first().text().trim();
      const rawDate = it.find("pubDate").text() || it.find("published").text() || it.find("updated").text() || it.find("dc\\:date").text();
      const pub = new Date(rawDate);
      return {
        title: stripTags(it.find("title").first().text()),
        description: stripTags(it.find("description").text() || it.find("summary").text() || it.find("content").text()).slice(0, 1000),
        link,
        publisher,
        date: isNaN(+pub) ? "" : kstDate(pub),
      };
    })
    .filter((x) => x.title && x.date && x.link);
}

/** Bing 링크(apiclick.aspx?...&url=원문)에서 원문 주소 꺼내기 */
export function bingOriginalUrl(link: string): string {
  try {
    const u = new URL(link);
    const real = u.searchParams.get("url");
    if (real && /^https?:\/\//i.test(real)) return real;
  } catch {}
  return link;
}

/** Bing 뉴스 RSS. 키가 필요 없고, 원문 기사 링크와 요약문을 준다. */
export function parseBingNewsRss(xml: string): NewsItem[] {
  const $ = cheerio.load(xml, { xml: true });
  return $("item")
    .toArray()
    .map((el) => {
      const it = $(el);
      const link = bingOriginalUrl(it.find("link").text().trim());
      let publisher = "";
      try {
        publisher = new URL(link).hostname.replace(/^www\./, "");
      } catch {}
      const pub = new Date(it.find("pubDate").text());
      return {
        title: stripTags(it.find("title").text()),
        description: stripTags(it.find("description").text()),
        link,
        publisher,
        date: isNaN(+pub) ? "" : kstDate(pub),
      };
    })
    .filter((x) => x.title && x.date && x.publisher && !x.publisher.endsWith("bing.com"));
}

export const bingNews: NewsSearch = {
  name: "Bing",
  async search(query) {
    const url = `https://www.bing.com/news/search?q=${encodeURIComponent(query)}&format=rss&setlang=ko-KR&cc=KR`;
    const res = await getText("Bing", url, { "User-Agent": USER_AGENT });
    return parseBingNewsRss(await res.text());
  },
};

interface NaverItem {
  title: string;
  originallink: string;
  link: string;
  description: string;
  pubDate: string;
}

/**
 * 네이버 뉴스 검색 API (구 개발자센터 키가 있는 경우만).
 * 2026년부터 신규 신청은 NAVER API HUB(네이버 클라우드)로 옮겨져 기본으로는 쓰지 않는다.
 */
export function naverNews(clientId: string, clientSecret: string): NewsSearch {
  return {
    name: "네이버",
    async search(query) {
      const url = `https://openapi.naver.com/v1/search/news.json?query=${encodeURIComponent(query)}&display=30&sort=date`;
      const res = await getText("네이버", url, { "X-Naver-Client-Id": clientId, "X-Naver-Client-Secret": clientSecret });
      const body = (await res.json()) as { items: NaverItem[] };
      return body.items.map((i) => {
        const link = i.originallink || i.link;
        let publisher = "";
        try {
          publisher = new URL(link).hostname.replace(/^www\./, "");
        } catch {}
        const pub = new Date(i.pubDate);
        return {
          title: stripTags(i.title),
          description: stripTags(i.description),
          link,
          publisher,
          date: isNaN(+pub) ? "" : kstDate(pub),
        };
      });
    },
  };
}

/**
 * 여러 검색원을 합치고 같은 기사(제목+언론사)는 하나로.
 * 한 검색원이 실패해도 나머지로 계속하되, 실패 사유는 searchDetailed의 stats에 남긴다.
 * 같은 검색어는 이 인스턴스가 사는 동안(= 한 번의 실행) 한 번만 요청한다 (성공한 결과만 기억).
 */
export function combineNews(sources: NewsSearch[]): NewsSearch {
  const cache = new Map<string, Promise<NewsSearchResult>>();
  const run = async (query: string): Promise<NewsSearchResult> => {
    const results = await Promise.allSettled(sources.map((s) => s.search(query)));
    const stats: ProviderStat[] = results.map((r, i) => {
      const name = sources[i].name ?? `검색원${i + 1}`;
      return r.status === "fulfilled"
        ? { name, count: r.value.length }
        : { name, count: 0, error: r.reason instanceof Error ? r.reason.message : String(r.reason) };
    });
    const ok = results.filter((r): r is PromiseFulfilledResult<NewsItem[]> => r.status === "fulfilled");
    if (!ok.length) throw (results[0] as PromiseRejectedResult).reason;
    const seen = new Set<string>();
    const items = ok
      .flatMap((r) => r.value)
      .filter((x) => {
        const key = `${x.publisher}|${x.title}`;
        if (seen.has(key)) return false;
        seen.add(key);
        return true;
      });
    return { items, stats };
  };
  const searchDetailed = (query: string) => {
    let p = cache.get(query);
    if (!p) {
      p = run(query);
      cache.set(query, p);
      p.catch(() => cache.delete(query));
    }
    return p;
  };
  return {
    searchDetailed,
    async search(query) {
      return (await searchDetailed(query)).items;
    },
  };
}
