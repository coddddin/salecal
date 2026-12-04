/**
 * 공지 본문 텍스트에서 "행사명 + 기간"을 뽑는다. 규칙 기반(무료).
 * 지원 형식 예:
 *   12.1(화) ~ 12.7(월) · 12월 1일 ~ 7일 · 2026.12.01 - 2026.12.07 · 12/1~12/7
 *   December 18 - January 5 · Dec 18, 2026 – Jan 5, 2027
 */

import { extractDiscount } from "./discount";
import { PAST_REF } from "./past-ref";

export { PAST_REF };

export interface Extracted {
  title: string;
  start: string;
  end: string;
  /** 날짜가 나온 원문 줄 (관리자 확인용) */
  snippet: string;
  /** 제목에 세일 관련 단어가 있는지 */
  hasKeyword: boolean;
  /** 같은 줄에 "취소/연기/cancelled" 표시가 있음 → 등록하지 않고, 이미 있으면 숨김 */
  cancelled?: boolean;
  /** 같은 줄·뒤따르는 줄에서 읽은 할인 정보 (예: "최대 70%") */
  discount?: string;
}

const CANCELLED = /(cancel+ed|postponed|called\s*off|취소|연기|중단)/i;

const KEYWORD = /(세일|할인|특가|페스타|페스티벌|위크|데이|기획전|블랙\s*프라이데이|클리어런스|빅\s*세일|sale|festival|fest|week|black\s*friday|deal)/i;

const DOW = "(?:\\s*[(（]\\s*[월화수목금토일]\\s*[)）])?";
// 연도(선택) + 월 + 일
const KO_DATE = `(?:(\\d{4})\\s*[.\\-/년]\\s*)?(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})\\s*일?${DOW}`;
const SEP = "\\s*(?:~|∼|〜|–|—|-|부터)\\s*";
// 끝 날짜: 전체 형식 또는 "7일"처럼 일만
const NOT_DURATION = "(?!\\s*(?:간|동안))";
const KO_RANGE = new RegExp(`${KO_DATE}${SEP}(?:${KO_DATE}|(\\d{1,2})\\s*일${NOT_DURATION}${DOW})`, "g");
// "12월 1일부터 7일간", "29일부터 7일간" → 시작일 + 기간
const KO_DURATION = new RegExp(`(?:${KO_DATE}|(\\d{1,2})\\s*일)\\s*(?:부터|에서)?\\s*(\\d{1,2})\\s*일\\s*(?:간|동안)`, "g");

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const EN_DATE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?";
const EN_RANGE = new RegExp(`${EN_DATE}\\s*(?:-|–|—|to|through)\\s*(?:${EN_DATE}|(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?)`, "gi");

const pad = (n: number) => String(n).padStart(2, "0");

function iso(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCMonth() !== m - 1) return null; // 2/30 같은 날짜 거르기
  return `${y}-${pad(m)}-${pad(d)}`;
}

/** 연도가 없으면: 오늘 기준 90일 이상 지난 날짜면 내년으로 본다 */
function inferYear(m: number, d: number, today: string): number {
  const ty = Number(today.slice(0, 4));
  const cand = iso(ty, m, d);
  if (!cand) return ty;
  const diff = (Date.parse(cand) - Date.parse(today)) / 86_400_000;
  return diff < -90 ? ty + 1 : ty;
}

function buildRange(
  sy: number | undefined,
  sm: number,
  sd: number,
  ey: number | undefined,
  em: number | undefined,
  ed: number,
  today: string,
): { start: string; end: string } | null {
  const startYear = sy ?? inferYear(sm, sd, today);
  const endMonth = em ?? sm;
  let endYear = ey ?? startYear;
  // 12월 → 1월처럼 해가 넘어가는 경우
  if (ey === undefined && (endMonth < sm || (endMonth === sm && ed < sd))) endYear = startYear + 1;
  const start = iso(startYear, sm, sd);
  const end = iso(endYear, endMonth, ed);
  if (!start || !end || end < start) return null;
  return { start, end };
}

/** 기사 날짜 기준으로 "1~7일"의 월을 정한다. 내달/다음 달이면 다음 달, 이미 지난 날이면 다음 달 */
function dayOnlyRange(sd: number, ed: number, rel: string | undefined, refDate: string): { start: string; end: string } | null {
  const [ry, rm] = refDate.split("-").map(Number);
  let y = ry;
  let m = rm;
  const next = () => {
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
  };
  if (rel && /내달|다음/.test(rel)) next();
  else if (!rel) {
    const cand = iso(y, m, sd);
    if (cand && (Date.parse(refDate) - Date.parse(cand)) / 86_400_000 > 7) next();
  }
  return buildRange(y, m, sd, undefined, ed < sd ? (m === 12 ? 1 : m + 1) : undefined, ed, refDate);
}

function cleanTitle(line: string, matched: string): string {
  return line
    .replace(matched, " ")
    .replace(/(기간|일정|행사\s*기간|이벤트\s*기간|period|dates?)\s*[:：]?/gi, " ")
    .replace(/[\[\]【】<>〈〉|·•※★☆▶►\-:：]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function pickTitle(lines: string[], i: number, matched: string): { title: string; hasKeyword: boolean } {
  const own = cleanTitle(lines[i], matched);
  if (own.length >= 2 && own.length <= 40 && KEYWORD.test(own)) return { title: own, hasKeyword: true };
  // 날짜 줄 위쪽 3줄에서 세일 단어가 있는 짧은 줄을 제목으로
  for (let k = i - 1; k >= Math.max(0, i - 3); k--) {
    const t = cleanTitle(lines[k], "");
    if (t.length >= 2 && t.length <= 40 && KEYWORD.test(t)) return { title: t, hasKeyword: true };
  }
  if (own.length >= 2 && own.length <= 40) return { title: own, hasKeyword: false };
  const prev = i > 0 ? cleanTitle(lines[i - 1], "") : "";
  return { title: prev.slice(0, 40), hasKeyword: false };
}

// 월 없이 일만 있는 기간: "1~7일", "1일부터 7일까지", "내달 1~7일" (기사 날짜 기준으로만 사용)
const DAY_RANGE = /(?:(이달|이번\s*달|내달|다음\s*달)\s*)?(\d{1,2})\s*일?\s*(?:~|∼|〜|-|부터)\s*(\d{1,2})\s*일(?!\s*(?:간|동안))/g;

export interface ExtractOptions {
  /**
   * 기사 날짜. 있으면 연도 추정 기준이 되고, "1~7일"처럼 월이 없는 표현도 읽는다.
   * (공지 페이지에서는 쓰지 않음: 근거 없는 월 추정을 피하기 위해)
   */
  refDate?: string;
}

const TIME_OF_DAY = /(?:오전|오후|밤|낮|저녁|새벽|자정|정오)?\s*\d{1,2}\s*시(?:\s*\d{1,2}\s*분)?|\d{1,2}:\d{2}|자정|정오/g;

/** 기사 날짜보다 이만큼 뒤의 기간은 쓰지 않는다 (몇 달 전에 미리 발표하는 경우는 드묾) */
const NEWS_MAX_AHEAD_DAYS = 120;

export function extractEvents(text: string, today: string, opts: ExtractOptions = {}): Extracted[] {
  const base = opts.refDate ?? today;
  const lines = text
    .split(/\n+/)
    // 보도자료 표현 "15일 오후 7시부터 25일 밤 11시 59분까지"에서 시각은 지운다
    .map((l) => l.replace(TIME_OF_DAY, " ").replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const out: Extracted[] = [];
  const seen = new Set<string>();

  lines.forEach((line, i) => {
    let rest = line; // 월이 있는 형식으로 읽은 부분을 지운 나머지 (일만 있는 형식 검사용)
    for (const m of line.matchAll(KO_RANGE)) {
      rest = rest.replace(m[0], " ");
      const [all, sy, sm, sd, ey, em, ed, edOnly] = m;
      const r = buildRange(
        sy ? +sy : undefined,
        +sm,
        +sd,
        ey ? +ey : undefined,
        em ? +em : undefined,
        ed ? +ed : +edOnly,
        base,
      );
      if (r) push(r, all, i);
    }
    for (const m of rest.matchAll(KO_DURATION)) {
      const [all, sy, sm, sd, dayOnly, n] = m;
      const days = +n;
      if (days < 1 || days > 60) continue;
      let startIso: string | null = null;
      if (sm) {
        const y = sy ? +sy : inferYear(+sm, +sd, base);
        startIso = iso(y, +sm, +sd);
      } else if (opts.refDate) {
        startIso = dayOnlyRange(+dayOnly, +dayOnly, undefined, opts.refDate)?.start ?? null;
      }
      if (!startIso) continue;
      const end = new Date(Date.parse(startIso) + (days - 1) * 86_400_000).toISOString().slice(0, 10);
      rest = rest.replace(all, " ");
      push({ start: startIso, end }, all, i);
    }
    if (opts.refDate) {
      for (const m of rest.matchAll(DAY_RANGE)) {
        const [all, rel, sd, ed] = m;
        const r = dayOnlyRange(+sd, +ed, rel, opts.refDate);
        if (r) push(r, all, i);
      }
    }
    for (const m of line.matchAll(EN_RANGE)) {
      const [all, smName, sd, sy, emName, ed, ey, edOnly, eyOnly] = m;
      const sm = MONTHS.indexOf(smName.slice(0, 3).toLowerCase()) + 1;
      const em = emName ? MONTHS.indexOf(emName.slice(0, 3).toLowerCase()) + 1 : undefined;
      const r = buildRange(
        sy ? +sy : undefined,
        sm,
        +sd,
        ey ? +ey : eyOnly ? +eyOnly : undefined,
        em,
        ed ? +ed : +edOnly,
        base,
      );
      if (r) push(r, all, i);
    }
  });
  return out;

  function push(r: { start: string; end: string }, matched: string, i: number) {
    if (opts.refDate) {
      if (PAST_REF.test(lines[i])) return;
      if ((Date.parse(r.start) - Date.parse(opts.refDate)) / 86_400_000 > NEWS_MAX_AHEAD_DAYS) return;
    }
    const picked = pickTitle(lines, i, matched);
    const cancelled = CANCELLED.test(lines[i]) || CANCELLED.test(picked.title);
    const title = picked.title.replace(new RegExp(CANCELLED.source, "gi"), "").replace(/\s+/g, " ").trim();
    const key = `${r.start}|${r.end}|${title}`;
    if (!title || seen.has(key)) return;
    seen.add(key);
    const discount = discountNear(lines, i);
    out.push({
      ...r,
      title,
      hasKeyword: picked.hasKeyword,
      snippet: lines[i].slice(0, 200),
      ...(cancelled ? { cancelled } : {}),
      ...(discount ? { discount } : {}),
    });
  }
}

/** 줄 안에 기간 표현이 있는지 (다른 행사의 줄인지 가르는 용도) */
function hasRange(line: string): boolean {
  return Boolean(line.match(KO_RANGE) || line.match(KO_DURATION) || line.match(EN_RANGE));
}

/** 날짜 줄과 뒤따르는 최대 2줄에서 할인 정보를 읽는다. 다른 기간이 나오는 줄부터는 다른 행사로 보고 멈춘다 */
function discountNear(lines: string[], i: number): string | undefined {
  const picked = [lines[i]];
  for (let k = i + 1; k <= i + 2 && k < lines.length; k++) {
    if (hasRange(lines[k])) break;
    picked.push(lines[k]);
  }
  return extractDiscount(picked.join("\n"));
}
