import * as cheerio from "cheerio";

const BLOCK = "p,div,li,tr,td,th,h1,h2,h3,h4,h5,h6,section,article,header,footer,dt,dd,a,span.title,strong";

/** HTML → 줄 단위 텍스트. selector가 있으면 그 영역만. */
export function htmlToText(html: string, selector?: string): string {
  const $ = cheerio.load(html);
  $("script,style,noscript,svg,iframe,template").remove();
  $("br").replaceWith("\n");
  $(BLOCK).each((_, el) => {
    $(el).append("\n");
  });
  const root = selector ? $(selector) : $("body");
  const text = (root.length ? root : $.root()).text();
  return text
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join("\n");
}

/** 같은 사이트 안에서 이벤트/공지로 보이는 링크 */
export function findEventLinks(html: string, baseUrl: string, limit = 3): string[] {
  const $ = cheerio.load(html);
  const base = new URL(baseUrl);
  const re = /(이벤트|기획전|세일|할인|공지|프로모션|event|sale|promotion|notice|deal)/i;
  const out = new Set<string>();
  $("a[href]").each((_, a) => {
    if (out.size >= limit) return;
    const href = $(a).attr("href") ?? "";
    const label = $(a).text().trim();
    if (!re.test(href) && !re.test(label)) return;
    try {
      const u = new URL(href, base);
      if (u.host !== base.host || !/^https?:$/.test(u.protocol)) return;
      u.hash = "";
      if (u.href !== base.href) out.add(u.href);
    } catch {}
  });
  return [...out];
}

/** 기사 본문으로 자주 쓰이는 영역 (언론사마다 다름). 못 찾으면 전체 본문 */
const ARTICLE_SELECTORS = [
  '[itemprop="articleBody"]',
  "#dic_area",
  "#articleBody",
  "#article-view-content-div",
  "#newsct_article",
  ".article_body",
  ".article-body",
  ".news_body",
  "article",
];

/**
 * 기사 HTML에서 검색어가 나온 문장과 바로 다음 문장만 뽑는다.
 * (기사에는 작년 행사, 다른 회사 행사 날짜도 섞여 있어서 범위를 좁힘)
 */
export function articleSnippets(html: string, query: string | string[], maxChars = 2000): string {
  let text = "";
  for (const sel of ARTICLE_SELECTORS) {
    const t = htmlToText(html, sel);
    if (t.length > 200) {
      text = t;
      break;
    }
  }
  if (!text) text = htmlToText(html);
  // 여러 검색어 중 하나라도 들어간 문장 (같은 행사의 다른 이름: "무진장 겨울 블프" / "무진장 블랙프라이데이")
  const qs = (Array.isArray(query) ? query : [query]).map((x) => x.replace(/\s+/g, "").toLowerCase()).filter(Boolean);
  const sentences = text
    .replace(/\n+/g, " ")
    .split(/(?<=[.!?。]|다\.)\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const picked: string[] = [];
  sentences.forEach((s, i) => {
    const squashed = s.replace(/\s+/g, "").toLowerCase();
    if (qs.some((q) => squashed.includes(q))) {
      picked.push(s);
      // 검색어 문장에 숫자가 없을 때만 다음 문장까지 (다른 행사 날짜가 섞이는 것 방지)
      if (!/\d/.test(s) && sentences[i + 1]) picked.push(sentences[i + 1]);
    }
  });
  return [...new Set(picked)].join("\n").slice(0, maxChars);
}

/** 페이지의 링크(a[href]) 수 (뉴스룸 따라가기 진단용) */
export function countLinks(html: string): number {
  return cheerio.load(html)("a[href]").length;
}

/** 뉴스룸 카드에서 링크 밖에 있는 제목까지 보려고 읽는 글자 수 */
const CARD_TEXT_MAX = 300;

/**
 * 목록 페이지에서 검색어가 들어간 같은 사이트 링크. 위에서부터 limit개.
 * 링크 글자 · title 속성 · 가장 가까운 li/article/카드 안의 글자(최대 300자) 중 하나에 있으면 일치.
 */
export function findLinksByText(html: string, baseUrl: string, query: string, limit = 8): string[] {
  const $ = cheerio.load(html);
  const base = new URL(baseUrl);
  const q = query.replace(/\s+/g, "").toLowerCase();
  const out = new Set<string>();
  $("a[href]").each((_, a) => {
    if (out.size >= limit) return;
    const squash = (t: string) => t.replace(/\s+/g, "").toLowerCase();
    const $a = $(a);
    const card = $a.closest("li, article, [class*=card], [class*=item]");
    const hay = [$a.text(), $a.attr("title") ?? "", card.length ? card.text().replace(/\s+/g, " ").trim().slice(0, CARD_TEXT_MAX) : ""];
    if (!hay.some((t) => squash(t).includes(q))) return;
    try {
      const u = new URL($(a).attr("href") ?? "", base);
      if (u.host !== base.host || !/^https?:$/.test(u.protocol)) return;
      u.hash = "";
      if (u.href !== base.href) out.add(u.href);
    } catch {}
  });
  return [...out];
}

/** 기사·보도자료의 발행일 (메타 태그 → time 태그 → 본문 첫 날짜). YYYY-MM-DD 또는 undefined */
export function publishedDate(html: string): string | undefined {
  const $ = cheerio.load(html);
  const candidates = [
    $('meta[property="article:published_time"]').attr("content"),
    $('meta[name="article:published_time"]').attr("content"),
    $('meta[itemprop="datePublished"]').attr("content"),
    $('meta[name="date"]').attr("content"),
    $("time[datetime]").first().attr("datetime"),
  ];
  for (const c of candidates) {
    const m = c?.match(/(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[1]}-${m[2]}-${m[3]}`;
  }
  const m = htmlToText(html).match(/(20\d{2})[.\-/]\s?(\d{1,2})[.\-/]\s?(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, "0")}-${m[3].padStart(2, "0")}`;
  return undefined;
}
