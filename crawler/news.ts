import * as cheerio from "cheerio";
import { isBrandOfficialHost, isCommunity } from "./community";
import { USER_AGENT } from "./fetch";
import { fetchWithRetry } from "./http";

/**
 * 검색 결과 하나의 성격.
 * - "press": 언론 보도 (없으면 이것으로 본다: Google·Bing·네이버 뉴스, 언론사 RSS)
 * - "ugc": 블로그·카페 등 이용자가 쓴 글. 언론 합의의 출처로 세지 않고 단서로만 쓴다
 * - "web": 성격을 아직 모르는 웹 문서 (Daum 웹 검색). combineNews가 언론사 도메인이면 press, 아니면 ugc로 정한다
 */
export type NewsKind = "press" | "ugc" | "web";

export interface NewsItem {
  title: string;
  /** 요약(있을 때). 제목과 함께 날짜를 찾는 데 쓴다 */
  description: string;
  link: string;
  /** 언론사 도메인. 블로그·카페는 "도메인/블로그·카페 이름" (서로 다른 블로그를 따로 센다) */
  publisher: string;
  /** 기사 날짜 (YYYY-MM-DD, KST) */
  date: string;
  /** 없으면 "press" */
  kind?: NewsKind;
  /** 단서 표시용 출처 이름 ("블로그", "카페", "웹", "보도자료") */
  channel?: string;
}

/** 이용자 글(블로그·카페·성격 모를 웹 문서): 언론 합의에 세지 않는다 */
export const isUgcItem = (it: Pick<NewsItem, "kind">) => it.kind === "ugc" || it.kind === "web";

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

/**
 * 잘 알려진 국내 언론사 도메인 (하위 도메인 포함). Daum 웹 검색 결과 중 이 도메인 글은 언론 보도로 본다.
 * 여기 없어도 같은 실행에서 Google·Bing·네이버 뉴스·언론사 RSS가 보도한 도메인이면 언론사로 본다 (combineNews).
 */
export const PRESS_DOMAINS = [
  "yna.co.kr", "newsis.com", "news1.kr", "hankyung.com", "mk.co.kr", "chosun.com", "donga.com", "joongang.co.kr",
  "hani.co.kr", "khan.co.kr", "sedaily.com", "mt.co.kr", "edaily.co.kr", "asiae.co.kr", "heraldcorp.com", "fnnews.com",
  "etnews.com", "zdnet.co.kr", "ddaily.co.kr", "inews24.com", "etoday.co.kr", "newspim.com", "ajunews.com", "dt.co.kr",
  "kmib.co.kr", "seoul.co.kr", "segye.com", "munhwa.com", "hankookilbo.com", "nocutnews.co.kr", "sbs.co.kr", "kbs.co.kr",
  "imbc.com", "ytn.co.kr", "jtbc.co.kr", "mbn.co.kr", "wowtv.co.kr", "sentv.co.kr", "businesspost.co.kr", "dailian.co.kr",
  "newdaily.co.kr", "ebn.co.kr", "bizwatch.co.kr", "mediapen.com", "newsway.co.kr", "consumernews.co.kr", "fashionbiz.co.kr",
  "fashionn.com", "ktnews.com", "econovill.com", "thebell.co.kr", "biz.chosun.com", "newswire.co.kr",
] as const;

/** 비교용 사이트 키: "news.mt.co.kr" → "mt.co.kr", "www.hankyung.com" → "hankyung.com". 블로그·카페("도메인/이름")는 그대로 */
export function siteKey(publisher: string): string {
  const p = publisher.trim().toLowerCase();
  if (p.includes("/")) return p;
  const labels = p.split(".");
  const n = /^(co|or|go|ne|re|ac|pe)$/.test(labels[labels.length - 2] ?? "") ? 3 : 2;
  return labels.slice(-n).join(".");
}

const underDomain = (host: string, d: string) => host === d || host.endsWith(`.${d}`);

/** 원문 기사 링크인지 (그냥 열 수 있음 = Google 뉴스·포털 중계 링크가 아님) */
export const isOriginalLink = (link: string) => articleOpenMode(link) === "plain" && !isAggregator(hostOfLink(link));

function hostOfLink(link: string): string {
  try {
    return new URL(link).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

/** 같은 기사로 볼 만큼 제목이 비슷한지 (기호·공백 무시, 한쪽이 잘린 제목이면 앞부분 일치) */
export function similarTitle(a: string, b: string): boolean {
  const k = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
  const x = k(a);
  const y = k(b);
  if (!x || !y) return false;
  if (x === y) return true;
  const [short, long] = x.length <= y.length ? [x, y] : [y, x];
  return short.length >= 12 && long.startsWith(short);
}

/**
 * 같은 기사(같은 언론사 + 비슷한 제목)는 하나로. 원문 링크가 있는 쪽을 남긴다
 * (Google 뉴스 링크는 robots.txt가 막아 본문을 열 수 없어서). 요약이 비어 있으면 다른 쪽 요약으로 채운다.
 */
export function dedupeNews(items: NewsItem[]): NewsItem[] {
  const out: NewsItem[] = [];
  for (const x of items) {
    const key = siteKey(x.publisher);
    const j = out.findIndex((o) => siteKey(o.publisher) === key && similarTitle(o.title, x.title));
    if (j < 0) {
      out.push(x);
      continue;
    }
    const o = out[j];
    if (!isOriginalLink(o.link) && isOriginalLink(x.link)) out[j] = { ...x, description: x.description || o.description };
    else if (!o.description && x.description) out[j] = { ...o, description: x.description };
  }
  return out;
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

export const kstDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);
/** HTML 태그·엔터티를 지운 한 줄 글자 */
export const stripTags = (s: string) =>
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
 * 여러 검색원을 합치고 같은 기사(같은 언론사 + 비슷한 제목)는 하나로 (원문 링크가 있는 쪽을 남김: dedupeNews).
 * 한 검색원이 실패해도 나머지로 계속하되, 실패 사유는 searchDetailed의 stats에 남긴다.
 * 같은 검색어는 이 인스턴스가 사는 동안(= 한 번의 실행) 한 번만 요청한다 (성공한 결과만 기억).
 * 성격 모를 웹 문서(kind "web")는 언론사 도메인(PRESS_DOMAINS + 이번 실행에서 뉴스 검색원이 보도한 도메인)이면 press, 아니면 ugc.
 */
export function combineNews(sources: NewsSearch[]): NewsSearch {
  const cache = new Map<string, Promise<NewsSearchResult>>();
  /** 이번 실행에서 뉴스 검색원이 보도한 언론사 (사이트 키) */
  const pressSites = new Set<string>(PRESS_DOMAINS.map(siteKey));
  const isPress = (publisher: string) => {
    const h = publisher.toLowerCase().replace(/^www\./, "");
    // 브랜드 공식몰·뉴스룸 글은 언론 보도가 아니다 (Google 뉴스에 뉴스룸이 실려도). 공식 링크로 따로 연다
    if (h.includes("/") || isBrandOfficialHost(h)) return false;
    return pressSites.has(siteKey(h)) || PRESS_DOMAINS.some((d) => underDomain(h, d));
  };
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
    const all = ok.flatMap((r) => r.value);
    for (const x of all) {
      if ((x.kind ?? "press") !== "press" || !x.publisher || x.publisher.includes("/")) continue;
      if (isAggregator(x.publisher) || isCommunity(x.publisher)) continue;
      pressSites.add(siteKey(x.publisher));
    }
    const resolved = all.map((x): NewsItem => (x.kind === "web" ? { ...x, kind: isPress(x.publisher) && !isCommunity(x.publisher) ? "press" : "ugc" } : x));
    return { items: dedupeNews(resolved), stats };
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
