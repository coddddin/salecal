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
  // 국내 언론사에서 쓰는 본문 영역 (맞지 않으면 다음 것으로 넘어감)
  "#articletxt",
  ".news_cnt_detail_wrap",
  "#textBody",
  ".story-news",
  "#article_content",
  "#articleText",
  ".article_view",
  "article",
];

/** 본문 영역을 못 찾아 페이지 전체를 읽을 때 지우는 메뉴·머리말·꼬리말 (메뉴 글이 첫 문장에 붙어 엉뚱한 날짜가 섞이지 않게) */
const PAGE_CHROME = "nav,header,footer,aside,form,[role=navigation],[role=banner],[role=contentinfo],.gnb,.lnb,.menu,#menu,#gnb,#header,#footer";

/** 기사 본문 안의 사진 설명·기자 구독 버튼·저작권 문구 영역 (발췌에 섞이지 않게 지움) */
const ARTICLE_NOISE =
  'figcaption,[class*="caption"],[class*="copyright"],[class*="byline"],[class*="subscribe"],[class*="reporter"],[class*="photo_desc"],[class*="img_desc"]';

/** 줄 안에서 지우는 꼬리말·화면 글자 (영역으로 못 지운 것) */
const NOISE_PHRASES: RegExp[] = [
  // "<저작권자(c) 연합뉴스, 무단 전재-재배포, AI 학습 및 활용 금지>", "ⓒ 한국경제 무단전재 및 재배포 금지"
  /[<〈]?\s*(?:저작권자|copyright|ⓒ|©|\(c\))[^>〉\n]{0,100}?(?:금지|reserved)[^>〉\n]{0,20}?(?:[>〉]|$)/gi,
  /무단\s*전재[^.\n]{0,40}?금지/g,
  // "2026/12/04 10:47 송고", "2026년12월04일 10시47분 송고"
  /\d{4}\/\d{1,2}\/\d{1,2}\s*\d{1,2}:\d{2}\s*송고/g,
  /\d{4}\s*년\s*\d{1,2}\s*월\s*\d{1,2}\s*일\s*\d{1,2}\s*시\s*\d{1,2}\s*분\s*송고/g,
  // 기자 구독 버튼·이전/다음·이미지 확대
  /구독\s*구독중/g,
  /(?:^|\s)이전\s+다음(?!\s*(?:달|주|해|날|회|번|날|시즌))/g,
  /이미지\s*확대/g,
  // 사진 설명의 출처: "[컬리 제공. 재판매 및 DB 금지]", "(사진=쿠팡)", "/사진제공=롯데백화점"
  /[\[(（][^\[\]()（）\n]{0,30}?(?:제공|사진\s*=)[^\[\]()（）\n]{0,30}[\])）]/g,
  /재판매\s*및\s*DB\s*금지/gi,
];
/**
 * 사진 설명 줄: 출처 표시("사진제공=", "/사진=", "[○○ 제공]") 앞의 짧은 글이 사진 설명이다.
 * 앞 글이 100자를 넘거나 기간처럼 보이는 말이 있으면 본문 문단으로 보고 출처 표시만 지운다
 */
const CAPTION_CREDIT = /[\[(（]?\s*(?:\/\s*)?사진\s*(?:제공)?\s*=\s*[^\s.,\])）]+[\])）]?|[\[(（][^\[\]()（）\n]{0,30}?제공[^\[\]()（）\n]{0,30}[\])）]/;
function dropCaption(line: string): string {
  const m = line.match(CAPTION_CREDIT);
  if (!m || m.index === undefined) return line;
  const before = line.slice(0, m.index);
  const after = line.slice(m.index + m[0].length);
  return before.length <= 100 && !PERIODISH.test(before) ? after : `${before} ${after}`;
}

/** 본문 텍스트에서 사진 설명·꼬리말·구독 버튼 글자를 뺀다 (발췌·진단 샘플에 섞이지 않게) */
export function stripArticleNoise(text: string): string {
  return text
    .split("\n")
    .map((l) => {
      let t = dropCaption(l);
      for (const re of NOISE_PHRASES) t = t.replace(re, " ");
      return t.replace(/\s+/g, " ").trim();
    })
    .filter(Boolean)
    .join("\n");
}

/**
 * 기간·종료일처럼 보이는 말 ("1일부터", "1~15일", "12.1~12.15", "15일까지", "7일간").
 * "…라고 8일 밝혔다" 같은 보도 날짜나 "2026.12.08 10:30" 같은 입력 시각은 해당하지 않는다
 */
const PERIODISH =
  /\d{1,2}\s*일?\s*(?:\([월화수목금토일]\)\s*)?(?:~|∼|〜|–|-|부터|까지)|(?:\d{1,2}\s*일|\d\s*주일?|이틀|사흘|나흘|닷새|엿새|일주일|열흘|보름)\s*(?:간|동안)|단\s*하루/;
const hasDate = (s: string) => PERIODISH.test(s);
/** 이름 문장에 날짜가 없을 때 뒤에서 더 보는 문장 수 ("…연다고 8일 밝혔다. 500개 브랜드가 참여한다. 행사는 15일까지.") */
const FOLLOW_SENTENCES = 2;

/**
 * 검색어 하나: 문자열이면 그 말(띄어쓰기·대소문자 무시)이 들어간 문장,
 * 문자열 배열이면 그 말들이 모두 들어간 문장 (예: ["롯데백화점", "정기세일"] → "롯데백화점은 … 정기세일을").
 * articleSnippets에 넘기는 목록 안에서만 이 뜻이다 (목록 자체가 문자열 배열이면 "이 중 하나")
 */
export type SnippetQuery = string | string[];

/**
 * 기사 HTML에서 검색어가 나온 문장만 뽑는다. 그 문장에 날짜가 없으면 날짜가 나오는 문장까지 뒤로 최대 2문장 더.
 * (기사에는 작년 행사, 다른 회사 행사 날짜도 섞여 있어서 범위를 좁힘)
 */
export function articleSnippets(html: string, query: SnippetQuery | SnippetQuery[], maxChars = 2000): string {
  let text = "";
  const $page = cheerio.load(html);
  $page(ARTICLE_NOISE).remove();
  const cleaned = $page.html();
  for (const sel of ARTICLE_SELECTORS) {
    // 없는 영역이면 건너뛴다 (htmlToText는 영역이 없으면 페이지 전체를 돌려줌: 메뉴·많이 본 뉴스가 섞이던 원인)
    if (!$page(sel).length) continue;
    const t = htmlToText(cleaned, sel);
    if (t.length > 200) {
      text = t;
      break;
    }
  }
  if (!text) {
    $page(PAGE_CHROME).remove();
    text = htmlToText($page.html());
  }
  // 여러 검색어 중 하나라도 들어간 문장 (같은 행사의 다른 이름: "무진장 겨울 블프" / "무진장 블랙프라이데이")
  const squash = (x: string) => x.replace(/\s+/g, "").toLowerCase();
  // 문자열 배열은 "이 중 하나" (모두 들어가야 하는 묶음은 [["롯데백화점", "정기세일"]]처럼 한 번 더 감싼다)
  const list: SnippetQuery[] = typeof query === "string" ? [query] : query;
  const qs = list
    .map((q) => (typeof q === "string" ? [squash(q)] : q.map(squash)).filter(Boolean))
    .filter((q) => q.length);
  const sentences = stripArticleNoise(text)
    .replace(/\n+/g, " ")
    // 문장 끝 마침표에서 나눈다. "12. 1 ~ 12. 15"처럼 숫자 사이의 점은 나누지 않음
    .split(/(?<=[!?。])\s+|(?<=\.)(?<!\d\.)\s+|(?<=\d\.)\s+(?!\d)/)
    .map((s) => s.trim())
    .filter(Boolean);
  const picked: string[] = [];
  sentences.forEach((s, i) => {
    const squashed = squash(s);
    if (!qs.some((q) => q.every((w) => squashed.includes(w)))) return;
    picked.push(s);
    // 검색어 문장에 날짜가 없을 때만 뒤 문장을 더 본다 (날짜가 나온 문장에서 멈춤: 다른 행사 날짜가 섞이는 것 방지)
    if (hasDate(s)) return;
    for (let k = i + 1; k <= i + FOLLOW_SENTENCES && k < sentences.length; k++) {
      picked.push(sentences[k]);
      if (hasDate(sentences[k])) break;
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
