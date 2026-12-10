/**
 * 공식몰 "기획전·이벤트 목록" 페이지에서 행사 카드(제목 · 기간 문구 · 링크)를 뽑는다. 규칙 기반(무료).
 * 뉴스 기사가 거의 나오지 않는 몰 자체 행사(예: G마켓 '월첫세일')를 찾으려는 용도.
 *
 * 카드 찾기 (일반 휴리스틱, 감시 대상에 cardSelector가 있으면 그 선택자만 쓴다)
 * - 링크(a[href])마다 위로 올라가며, 다른 주소의 링크가 섞이지 않고 글자가 CARD_TEXT_MAX자 이하인 가장 큰 상자를 카드로 본다
 * - 링크가 없거나 자바스크립트로 여는 카드는 기간 문구가 있는 li·article·카드 상자를 카드로 본다 (링크는 목록 주소)
 * - 제목: 제목처럼 보이는 요소(h1~h6, class에 title/tit/subject/name, strong) → 이미지 alt → 기간·배지가 아닌 첫 줄
 * - 기간 문구: 날짜 범위처럼 보이는 첫 줄
 * 본문 전체는 저장하지 않는다. 행사 이름 · 기간 · 링크만 쓴다.
 */
import * as cheerio from "cheerio";
import { extractEvents } from "./extract";
import { canonicalName, matchKnownName, normalizeSaleName } from "./names";

export interface ListingCard {
  /** 카드 제목 (최대 TITLE_MAX자) */
  title: string;
  /** 기간 문구 (없으면 "") */
  period: string;
  /** 카드 링크 (없으면 목록 주소) */
  link: string;
}

/** 카드 하나의 글자 수 상한 (이보다 크면 여러 카드를 감싼 상자) */
export const CARD_TEXT_MAX = 400;
/** 목록 하나에서 볼 카드 수 상한 */
export const LISTING_MAX_CARDS = 80;
/** 이보다 긴 기간은 상시 기획전으로 보고 제외 */
export const LISTING_MAX_DAYS = 60;
const TITLE_MAX = 60;

/** 날짜 범위처럼 보이는 문구: "2026.12.01 ~ 2026.12.07", "12.1(화)~12.7(월)", "12월 1일 ~ 7일", "12/1-12/7" */
const PERIOD_HINT =
  /\d{1,2}\s*[./월]\s*\d{1,2}\s*일?\s*(?:[(（][월화수목금토일][)）])?\s*(?:\d{1,2}:\d{2}\s*)?(?:~|∼|〜|–|—|-|부터)\s*(?:\d{2,4}\s*[./년]\s*)?\d{1,2}/;
/** 기간 문구가 없는 카드는 제목이 행사처럼 보일 때만 남긴다 (메뉴·회원가입 같은 링크는 버림) */
const SALEISH = /(세일|할인|특가|페스타|페스티벌|위크|데이|기획전|블프|블랙\s*프라이데이|대전|딜|이벤트|sale|week|day|deal|fest|event)/i;
/** 제목으로 쓰지 않는 짧은 배지 글자 */
const BADGE = /^(?:최대\s*\d+\s*%.*|D\s*-\s*\d+|D-?DAY|NEW|HOT|BEST|진행\s*중|진행중|예정|오픈\s*예정|종료|마감\s*임박|마감|단독|이벤트|기획전|EVENT|\d+%|~?\s*\d+\s*%\s*(?:할인|off)?)$/i;
const TITLE_SEL = "h1,h2,h3,h4,h5,h6,[class*=title],[class*=tit],[class*=subject],[class*=name],strong,b";
const BLOCK = "p,div,li,tr,td,th,h1,h2,h3,h4,h5,h6,section,article,dt,dd,a,span,strong,em,b";
const SKIP_AREAS = "script,style,noscript,svg,iframe,template,nav,header,footer,[role=navigation],[role=banner],[role=contentinfo],#gnb,#header,#footer,.gnb,.lnb";

const squashLen = (s: string) => s.replace(/\s+/g, "").length;

/** cheerio의 요소 타입 (domhandler를 직접 가져오지 않으려고 추론) */
type El = Extract<ReturnType<ReturnType<ReturnType<typeof cheerio.load>["root"]>["children"]>[number], { attribs: Record<string, string> }>;

function linesOf($: cheerio.CheerioAPI, el: El): string[] {
  const c = $(el).clone();
  c.find("br").replaceWith("\n");
  c.find(BLOCK).each((_, x) => {
    $(x).append("\n");
  });
  return c
    .text()
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

function hrefKey(href: string, base: URL): string | null {
  const h = href.trim();
  if (!h || h === "#" || /^(?:javascript|mailto|tel):/i.test(h)) return null;
  try {
    const u = new URL(h, base);
    if (!/^https?:$/.test(u.protocol)) return null;
    u.hash = "";
    return u.href;
  } catch {
    return null;
  }
}

function cardTitle($: cheerio.CheerioAPI, el: El, lines: string[]): string {
  const ok = (t: string | undefined) => {
    const s = (t ?? "").replace(/\s+/g, " ").trim();
    return s.length >= 2 && !PERIOD_HINT.test(s) && !BADGE.test(s) ? s : "";
  };
  const picks: string[] = [];
  $(el)
    .find(TITLE_SEL)
    .each((_, x) => {
      // 제목 요소 안에 기간이 같이 있으면 줄 단위로 나눠 기간이 아닌 줄만
      for (const l of linesOf($, x)) {
        const s = ok(l);
        if (s) picks.push(s);
      }
    });
  const alt = ok($(el).find("img[alt]").first().attr("alt"));
  const title = ok($(el).is("a") ? $(el).attr("title") : $(el).find("a[title]").first().attr("title"));
  const first = lines.map(ok).find(Boolean) ?? "";
  return (picks[0] || alt || title || first).slice(0, TITLE_MAX);
}

/**
 * 목록 HTML에서 행사 카드를 뽑는다. selector: 감시할 영역, cardSelector: 카드 하나의 선택자 (둘 다 선택).
 * 같은 링크·같은 제목+기간의 카드는 한 번만.
 */
export function parseListingCards(
  html: string,
  listUrl: string,
  opts: { selector?: string; cardSelector?: string; max?: number } = {},
): ListingCard[] {
  const $ = cheerio.load(html);
  $(SKIP_AREAS).remove();
  const base = new URL(listUrl);
  const scope = opts.selector && $(opts.selector).length ? $(opts.selector) : $("body").length ? $("body") : $.root();
  const max = opts.max ?? LISTING_MAX_CARDS;

  const boxes: El[] = [];
  if (opts.cardSelector) {
    boxes.push(...scope.find(opts.cardSelector).toArray());
  } else {
    const distinctHrefs = (el: El) => {
      const s = new Set<string>();
      $(el)
        .find("a[href]")
        .addBack("a[href]")
        .each((_, a) => {
          const k = hrefKey($(a).attr("href") ?? "", base);
          if (k) s.add(k);
        });
      return s.size;
    };
    for (const a of scope.find("a[href]").toArray()) {
      if (!hrefKey($(a).attr("href") ?? "", base)) continue;
      let box: El = a;
      for (let p = $(a).parent(); p.length && !p.is("body,html,main,ul,ol,table,tbody"); p = p.parent()) {
        if (distinctHrefs(p[0]) > 1 || squashLen(p.text()) > CARD_TEXT_MAX) break;
        box = p[0];
      }
      boxes.push(box);
    }
    // 링크가 없는(자바스크립트로 여는) 카드: 기간 문구가 있는 작은 상자
    for (const el of scope.find("li, article, [class*=card], [class*=item]").toArray()) {
      const t = $(el).text();
      if (squashLen(t) > CARD_TEXT_MAX || !PERIOD_HINT.test(t)) continue;
      if (boxes.some((b) => b === el || $(b).find(el).length || $(el).find(b).length)) continue;
      boxes.push(el);
    }
  }

  const out: ListingCard[] = [];
  const seenBox = new Set<El>();
  const seenKey = new Set<string>();
  for (const box of boxes) {
    if (out.length >= max) break;
    if (seenBox.has(box)) continue;
    seenBox.add(box);
    const lines = linesOf($, box);
    const period = lines.find((l) => PERIOD_HINT.test(l)) ?? "";
    const title = cardTitle($, box, lines);
    if (!title || (!period && !SALEISH.test(title))) continue;
    const a = $(box).is("a[href]") ? $(box) : $(box).find("a[href]").first();
    const link = (a.length && hrefKey(a.attr("href") ?? "", base)) || base.href;
    const key = link !== base.href ? link : `${title}|${period}`;
    if (seenKey.has(key)) continue;
    seenKey.add(key);
    out.push({ title, period: period.slice(0, 120), link });
  }
  return out;
}

/** 세일이 아닌 카드 (쿠폰·응모·출석 등 참여형 이벤트) */
export const NON_SALE =
  /(쿠폰|응모|출석|룰렛|퀴즈|댓글|리뷰|후기|포토|당첨|발표|경품|추첨|래플|럭키\s*드로우|드로우|체험단|서포터즈|스탬프|도장|미션|게임|뽑기|가입|신규\s*회원|앱\s*(?:설치|다운)|친구\s*초대|공유|구독|알림\s*신청|사전\s*알림|설문|투표|기부|적립|캐시백|페이백|청구\s*할인|카드사|멤버십|등급)/i;
/** 상시·매일 열리는 기획전 (새 행사로 보지 않음) */
export const ALWAYS_ON = /(상시|상설|연중|매일|데일리|원데이|타임\s*딜|오늘의\s*(?:특가|딜)|always|everyday|365)/i;

export type CardVerdict =
  | { kind: "non-sale" }
  | { kind: "always" }
  | { kind: "no-period" }
  | { kind: "too-long"; days: number }
  | { kind: "ended" }
  | { kind: "known"; name: string }
  /** 새 이름. sure = 세일 이름 모양이 뚜렷함 (아니면 승인 대기) */
  | { kind: "new"; name: string; start: string; end: string; sure: boolean };

const dayDiff = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86_400_000);

/**
 * 카드 하나를 판정한다 (저장은 하지 않음).
 * - 쿠폰·응모·출석 등 → non-sale, 상시 기획전 → always
 * - 기간 문구에서 기간을 못 읽음 → no-period, LISTING_MAX_DAYS일 초과 → too-long (상시로 봄), 이미 끝남 → ended
 * - 알려진 행사 이름(과거 기록·패턴·감시 중인 이름·일정 제목)과 같으면 → known (새 행사만 다룬다)
 * - 그 밖 → new. 제목이 세일 이름 모양(세일 단어로 끝나고 할인율·서비스명이 아님)이면 sure
 */
export function judgeCard(card: ListingCard, today: string, ctx: { aliases: string[]; known: string[] }): CardVerdict {
  const t = card.title;
  if (NON_SALE.test(t)) return { kind: "non-sale" };
  if (ALWAYS_ON.test(t) || ALWAYS_ON.test(card.period)) return { kind: "always" };
  if (!card.period) return { kind: "no-period" };
  const x = extractEvents(card.period, today, { fallbackTitle: t }).find((e) => !e.cancelled);
  if (!x) return { kind: "no-period" };
  const days = dayDiff(x.start, x.end);
  if (days > LISTING_MAX_DAYS) return { kind: "too-long", days };
  if (x.end < today) return { kind: "ended" };
  const clean = normalizeSaleName(t, ctx.aliases);
  const name = clean ?? t;
  const known = matchKnownName(canonicalName(name, ctx.aliases), ctx.known, ctx.aliases);
  if (known) return { kind: "known", name: known };
  return { kind: "new", name, start: x.start, end: x.end, sure: Boolean(clean) };
}
