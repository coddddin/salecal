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
