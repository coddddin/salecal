/**
 * 커뮤니티 게시판(핫딜·쇼핑 정보) 읽기. 조기 경보용 단서로만 쓴다.
 * - 글 제목·날짜·주소, 그리고 글 속 바깥 링크만 본다. 본문·작성자(닉네임)는 저장하지 않는다.
 * - RSS/Atom이면 피드로, 아니면 목록 페이지에서 글 링크(postPattern)를 찾는다.
 * - 봇 확인 페이지(Cloudflare 등)는 우회하지 않고 오류로 알린다.
 */
import * as cheerio from "cheerio";
import { BRAND_BY_ID, BRANDS } from "../src/data/brands";

export interface CommunityPost {
  title: string;
  link: string;
  /** 글 날짜 (YYYY-MM-DD, KST). 목록에서 못 찾으면 "" */
  date: string;
  /** 글(피드 요약)에 들어 있던 바깥 링크 (http/https만, 리디렉션 감싼 주소는 풀어서) */
  outbound: string[];
}

/** 이 일 수보다 오래된 글은 쓰지 않는다 */
export const COMMUNITY_MAX_AGE_DAYS = 30;

/**
 * 커뮤니티 사이트 도메인. 뉴스·RSS 합의에서 언론사로 세지 않는다 (하위 도메인 포함).
 * 커뮤니티 글은 단서일 뿐 독립된 보도가 아니다.
 */
export const COMMUNITY_DOMAINS = [
  "ppomppu.co.kr",
  "quasarzone.com",
  "ruliweb.com",
  "clien.net",
  "dcinside.com",
  "fmkorea.com",
  "arca.live",
  "theqoo.net",
  "instiz.net",
  "inven.co.kr",
  "bobaedream.co.kr",
  "82cook.com",
  "mlbpark.donga.com",
] as const;

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};
const underDomain = (host: string, d: string) => host === d || host.endsWith(`.${d}`);

/** 커뮤니티 사이트 도메인인지 (언론사 이름이 도메인이 아닐 수도 있어 둘 다 본다) */
export function isCommunity(publisherOrUrl: string): boolean {
  const h = (publisherOrUrl.includes("/") ? hostOf(publisherOrUrl) : publisherOrUrl).trim().toLowerCase().replace(/^www\./, "");
  return COMMUNITY_DOMAINS.some((d) => underDomain(h, d));
}

const kstDate = (d: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul" }).format(d);

/** 봇 확인·차단 페이지 (우회하지 않는다) */
export function isChallengePage(body: string): boolean {
  return /cf-browser-verification|challenge-platform|cf_chl_|captcha-delivery|<title>\s*(?:Just a moment|Attention Required|Access Denied)/i.test(body.slice(0, 20_000));
}

/** 리디렉션으로 감싼 링크(…?url=원래주소, …?target=…)를 푼다 */
export function unwrapLink(link: string): string {
  try {
    const u = new URL(link);
    for (const k of ["url", "target", "u", "to", "redirect", "link"]) {
      const v = u.searchParams.get(k);
      if (v && /^https?:\/\//i.test(v)) return v;
    }
  } catch {}
  return link;
}

/** HTML 조각에서 http(s) 링크 (a[href] + 글자로 쓴 주소) */
export function linksIn(html: string, base?: string): string[] {
  const out = new Set<string>();
  const $ = cheerio.load(`<x>${html}</x>`);
  $("a[href]").each((_, a) => {
    try {
      const u = new URL($(a).attr("href") ?? "", base);
      if (/^https?:$/.test(u.protocol)) out.add(unwrapLink(u.href));
    } catch {}
  });
  for (const m of $.text().matchAll(/https?:\/\/[^\s"'<>()\]]+/g)) out.add(unwrapLink(m[0]));
  return [...out];
}

/** 목록 줄에서 날짜 읽기: "2026.12.05", "26.12.05", "2026-12-05", "12-05", "12.05", 시각만 있으면 오늘 */
export function rowDate(text: string, today: string): string {
  const pad = (n: string | number) => String(n).padStart(2, "0");
  let m = text.match(/(20\d{2})[.\-/]\s?(\d{1,2})[.\-/]\s?(\d{1,2})/);
  if (m) return `${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = text.match(/(?<!\d)(\d{2})[.\-/](\d{1,2})[.\-/](\d{1,2})(?!\d)/);
  if (m) return `20${m[1]}-${pad(m[2])}-${pad(m[3])}`;
  m = text.match(/(?<![\d.:])(\d{1,2})[.\-/](\d{1,2})(?![\d.:])/);
  if (m && +m[1] >= 1 && +m[1] <= 12 && +m[2] >= 1 && +m[2] <= 31) {
    const y = Number(today.slice(0, 4));
    const d = `${y}-${pad(m[1])}-${pad(m[2])}`;
    return d > today ? `${y - 1}-${pad(m[1])}-${pad(m[2])}` : d; // 미래 날짜면 작년 글
  }
  if (/(?<!\d)\d{1,2}:\d{2}(?!\d)/.test(text)) return today; // 오늘 글은 시각만 보여 주는 게시판이 많음
  return "";
}

/**
 * 게시판 RSS/Atom 또는 목록 HTML → 글 목록.
 * postPattern: 목록 HTML에서 글 링크로 볼 주소 모양 (RSS면 쓰지 않음)
 */
export function parseCommunityBoard(body: string, boardUrl: string, today: string, postPattern?: string): CommunityPost[] {
  const head = body.slice(0, 1000);
  if (/<rss[\s>]|<feed[\s>]|<rdf:RDF/i.test(head)) return parseCommunityFeed(body);
  return parseCommunityList(body, boardUrl, today, postPattern);
}

function parseCommunityFeed(xml: string): CommunityPost[] {
  const $ = cheerio.load(xml, { xml: true });
  const entries = $("item").length ? $("item").toArray() : $("entry").toArray();
  const out: CommunityPost[] = [];
  const seen = new Set<string>();
  for (const el of entries) {
    const it = $(el);
    const link = (it.find("link").attr("href") ?? it.find("link").first().text()).trim();
    const rawDate = it.find("pubDate").text() || it.find("published").text() || it.find("updated").text() || it.find("dc\\:date").text();
    const pub = new Date(rawDate.trim());
    const title = cheerio
      .load(`<x>${it.find("title").first().text()}</x>`)("x")
      .text()
      .replace(/\s+/g, " ")
      .trim();
    // 요약에서는 링크만 꺼낸다 (본문 글은 저장하지 않음)
    const desc = it.find("description").text() || it.find("summary").text() || it.find("content").text();
    if (!title || !link || seen.has(link)) continue;
    seen.add(link);
    out.push({ title, link, date: isNaN(+pub) ? "" : kstDate(pub), outbound: linksIn(desc, link).filter((u) => u !== link) });
  }
  return out;
}

function parseCommunityList(html: string, boardUrl: string, today: string, postPattern?: string): CommunityPost[] {
  const $ = cheerio.load(html);
  const base = new URL(boardUrl);
  let re: RegExp | null = null;
  try {
    re = postPattern ? new RegExp(postPattern) : null;
  } catch {
    re = null;
  }
  const out: CommunityPost[] = [];
  const seen = new Set<string>();
  $("a[href]").each((_, a) => {
    const $a = $(a);
    let u: URL;
    try {
      u = new URL($a.attr("href") ?? "", base);
    } catch {
      return;
    }
    if (u.host !== base.host || !/^https?:$/.test(u.protocol)) return;
    if (re ? !re.test(u.pathname + u.search) : !/(?:wr_id|document_srl|articleId|[?&]no)=\d+|\/\d{5,}(?:[/?#]|$)/.test(u.pathname + u.search)) return;
    u.hash = "";
    const title = ($a.attr("title") || $a.text()).replace(/\s+/g, " ").trim();
    if (title.length < 4 || seen.has(u.href)) return;
    seen.add(u.href);
    const row = $a.closest("tr, li, [class*=item], [class*=list-row], [class*=row]");
    const date = row.length ? rowDate(row.text().replace(/\s+/g, " "), today) : "";
    out.push({ title, link: u.href, date, outbound: [] });
  });
  return out;
}

/**
 * 브랜드 공식몰 도메인 (하위 도메인 포함). 글 속 링크가 여기로 가면 공식 페이지로 보고 열어 본다.
 * 기본은 brands.ts의 홈페이지 도메인, 그 밖에 같은 회사가 쓰는 도메인을 더한다.
 */
const EXTRA_OFFICIAL_DOMAINS: Record<string, string[]> = {
  hyundaidept: ["thehyundai.com"],
  steam: ["steampowered.com"],
  epic: ["epicgames.com"],
  playstation: ["playstation.com"],
  ssg: ["ssg.com"],
};
/** 공식 도메인이지만 상품·제휴 리디렉션이라 일정이 없는 하위 도메인 */
const NOT_EVENT_HOSTS = /^(?:link|ads?|track|click|img|image|static|cdn)\d*\./;

export function officialDomainsOf(brandId: string): string[] {
  const b = BRAND_BY_ID[brandId];
  const home = b ? hostOf(b.url) : "";
  return [...new Set([home, ...(EXTRA_OFFICIAL_DOMAINS[brandId] ?? [])].filter(Boolean))];
}

/** 주소가 이 브랜드의 공식 도메인(하위 도메인 포함)인지 */
export function isOfficialHostOf(url: string, brandId: string): boolean {
  const h = hostOf(url);
  return Boolean(h) && officialDomainsOf(brandId).some((d) => underDomain(h, d));
}

/** 행사·기획전 페이지로 보이는 주소 (상품 상세 등은 일정이 없어 열지 않는다) */
const EVENTISH = /(event|promotion|promo|plan|exhibit|campaign|special|sale|deal|festa|benefit|bigsmile|이벤트|기획전)/i;

/** 글 속 링크가 이 브랜드 공식몰의 행사 페이지인지 */
export function isOfficialEventLink(url: string, brandId: string): boolean {
  const h = hostOf(url);
  if (!h || NOT_EVENT_HOSTS.test(h)) return false;
  if (!officialDomainsOf(brandId).some((d) => underDomain(h, d))) return false;
  let decoded = url;
  try {
    decoded = decodeURIComponent(url);
  } catch {}
  return EVENTISH.test(decoded.replace(/^https?:\/\/[^/]+/, "")) || EVENTISH.test(h.split(".")[0]);
}

/** 글 HTML에서 바깥 링크만 (본문 글은 버린다) */
export function postOutboundLinks(html: string, postUrl: string): string[] {
  const $ = cheerio.load(html);
  const out = new Set<string>();
  $("a[href]").each((_, a) => {
    try {
      const u = new URL($(a).attr("href") ?? "", postUrl);
      if (/^https?:$/.test(u.protocol)) out.add(unwrapLink(u.href));
    } catch {}
  });
  return [...out];
}

/** 어느 브랜드든 공식 도메인(하위 도메인 포함)인지 */
export function isBrandOfficialHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^www\./, "");
  return BRANDS.some((b) => officialDomainsOf(b.id).some((d) => underDomain(h, d)));
}
