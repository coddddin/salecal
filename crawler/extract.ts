/**
 * 공지 본문 텍스트에서 "행사명 + 기간"을 뽑는다. 규칙 기반(무료).
 * 지원 형식 예:
 *   12.1(화) ~ 12.7(월) · 12월 1일 ~ 7일 · 2026.12.01 - 2026.12.07 · 12/1~12/7
 *   December 18 - January 5 · Dec 18, 2026 – Jan 5, 2027
 *   27일부터 12월 3일까지 · 12월 1일부터 7일간
 * 기사 날짜가 있으면 더: 1~7일 · 오늘부터 11일간 · 12일부터 나흘간 · 오는 8일 '…' 프로모션(하루)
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
// "12월 1일부터 오는 15일까지"의 "오는"은 건너뛴다
const SEP = "\\s*(?:~|∼|〜|–|—|-|부터)\\s*(?:오는\\s*)?";
// 끝 날짜: 전체 형식 또는 "7일"처럼 일만
const NOT_DURATION = "(?!\\s*(?:간|동안))";
// 끝 날짜가 "내달 4일"이면 시작 달의 다음 달
const KO_RANGE = new RegExp(`${KO_DATE}${SEP}(?:${KO_DATE}|(?:(내달|다음\\s*달)\\s*)?(\\d{1,2})\\s*일${NOT_DURATION}${DOW})`, "g");
// 기간 길이: "7일간", "2주간", "나흘간", "일주일간"
const DURATION_WORDS: Record<string, number> = { 이틀: 2, 사흘: 3, 나흘: 4, 닷새: 5, 엿새: 6, 이레: 7, 일주일: 7, 열흘: 10, 보름: 15 };
const DURATION = `(?:(\\d{1,2})\\s*일|(\\d)\\s*주일?|(${Object.keys(DURATION_WORDS).join("|")}))\\s*(?:간|동안)`;
/** 기간 길이(일). 못 읽으면 0 */
function durationDays(n: string | undefined, weeks: string | undefined, word: string | undefined): number {
  return n ? +n : weeks ? +weeks * 7 : word ? DURATION_WORDS[word] : 0;
}
// "12월 1일부터 7일간", "29일부터 7일간", "12일부터 나흘간", "오는 12일부터 일주일간", "오늘부터 11일간" → 시작일 + 길이 - 1
// (월 없는 날·오늘·내일은 기사 날짜가 있을 때만 읽는다)
const KO_DURATION = new RegExp(
  `(?:${KO_DATE}|(?:(이달|이번\\s*달|내달|다음\\s*달|지난\\s*달|지난|오는)\\s*)?(\\d{1,2})\\s*일|(오늘|금일|내일))\\s*(?:부터|에서)?\\s*${DURATION}`,
  "g",
);

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const EN_DATE = "(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?";
const EN_RANGE = new RegExp(`${EN_DATE}\\s*(?:-|–|—|to|through)\\s*(?:${EN_DATE}|(\\d{1,2})(?:st|nd|rd|th)?(?:,?\\s*(\\d{4}))?)`, "gi");

const pad = (n: number) => String(n).padStart(2, "0");
const addDaysIso = (d: string, n: number) => new Date(Date.parse(d) + n * 86_400_000).toISOString().slice(0, 10);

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

/**
 * 기사 날짜 기준으로 "1~7일"의 월을 정한다. 내달/다음 달이면 다음 달.
 * 달 표시가 없으면 기사 달로 보되, 시작일이 일주일 넘게 지났고 끝날도 이미 지났으면 다음 달로 본다
 * (12월 9일 기사의 "1일부터 15일까지"는 진행 중인 12월 행사, 12월 20일 기사의 "1~7일"은 1월 행사).
 * "지난 1일부터"처럼 지난 날이 분명하면 기사 날짜보다 뒤일 때 지난달로 본다.
 * endNextMonth: "28일부터 내달 4일까지"처럼 끝 날짜만 다음 달
 */
function dayOnlyRange(
  sd: number,
  ed: number,
  rel: string | undefined,
  refDate: string,
  endNextMonth = false,
  lenDays?: number,
): { start: string; end: string } | null {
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
  else if (rel && /오는/.test(rel)) {
    // "오는 8일"은 기사 날짜 뒤: 이미 지난 날이면 다음 달
    const cand = iso(y, m, sd);
    if (cand && cand < refDate) next();
  } else if (rel && /지난\s*달/.test(rel)) {
    m -= 1;
    if (m < 1) {
      m = 12;
      y -= 1;
    }
  } else if (rel && /지난/.test(rel)) {
    const cand = iso(y, m, sd);
    if (cand && cand > refDate) {
      m -= 1;
      if (m < 1) {
        m = 12;
        y -= 1;
      }
    }
  } else if (!rel && !endNextMonth) {
    const cand = iso(y, m, sd);
    const candEnd = cand && lenDays ? addDaysIso(cand, lenDays - 1) : ed >= sd ? iso(y, m, ed) : null;
    const ended = !candEnd || candEnd < refDate;
    if (cand && (Date.parse(refDate) - Date.parse(cand)) / 86_400_000 > 7 && ended) next();
  }
  const nextOf = (x: number) => (x === 12 ? 1 : x + 1);
  return buildRange(y, m, sd, undefined, endNextMonth || ed < sd ? nextOf(m) : undefined, ed, refDate);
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

// 월 없이 일만 있는 기간: "1~7일", "1일부터 7일까지", "내달 1~7일", "오는 11일부터 17일까지", "11일부터 오는 17일까지",
// "28일부터 다음 달 4일까지", "지난 1일부터 15일까지" (기사 날짜 기준으로만 사용)
const REL_MONTH = "이달|이번\\s*달|내달|다음\\s*달";
const DAY_RANGE = new RegExp(
  `(?:(${REL_MONTH}|지난\\s*달|지난)\\s*)?(?:오는\\s*)?(\\d{1,2})\\s*일?\\s*(?:~|∼|〜|-|부터)\\s*(?:오는\\s*)?(?:(내달|다음\\s*달)\\s*)?(\\d{1,2})\\s*일(?!\\s*(?:간|동안))`,
  "g",
);

export interface ExtractOptions {
  /**
   * 기사 날짜. 있으면 연도 추정 기준이 되고, "1~7일"처럼 월이 없는 표현도 읽는다.
   * (공지 페이지에서는 쓰지 않음: 근거 없는 월 추정을 피하기 위해)
   */
  refDate?: string;
  /** 날짜 줄과 위쪽 줄에서 제목을 못 찾았을 때 쓸 제목 (새 행사 찾기: 이미 아는 행사 이름). 없으면 그 기간은 버린다 */
  fallbackTitle?: string;
}

/**
 * "지난달 28일부터", "지난 11월 28일부터": 이미 시작해 진행 중인 행사의 시작일. 지난 행사(PAST_REF)로 보지 않는다
 * ("…열린", "…진행됐다"처럼 끝난 말이 따로 있으면 그 말로 걸러진다)
 */
const ONGOING_START = /지난\s*(?:달|\d{1,2}\s*월)\s*\d{1,2}\s*일\s*(?:부터|에?\s*시작)/g;

// 사이에 숫자 없는 말이 30자까지 낀 "N일부터(N일 시작해) … M일까지"
const SPLIT_DAY_RANGE = /(?:(지난\s*달|지난|오는)\s*)?(\d{1,2})\s*일\s*(?:부터|에?\s*시작(?:해|한|된|돼|하여)?)[^\d~∼〜]{1,30}?(?:오는\s*)?(\d{1,2})\s*일\s*까지/g;

// 시작에는 일만, 끝에만 달이 있는 기간: "오는 27일부터 12월 3일까지", "28일~1월 4일"
const DAY_TO_MONTH = new RegExp(
  `(?:(지난|오는)\\s*)?(\\d{1,2})\\s*일${DOW}\\s*(?:~|∼|〜|–|—|-|부터)\\s*(?:오는\\s*)?(?:(\\d{4})\\s*년\\s*)?(\\d{1,2})\\s*월\\s*(\\d{1,2})\\s*일`,
  "g",
);

/**
 * 하루짜리 행사: "오는 8일 'E쿠폰 메가 데이' 프로모션", "7일 단 하루", "내달 12일 '컬리뷰티페스타' 개최".
 * 날짜 바로 뒤(다른 날짜가 나오기 전 30자 안)에 행사 문맥(EVENT_CONTEXT)이 있고, 행사가 아닌 일(NOT_EVENT)이 없을 때만 읽는다.
 * "8일 밝혔다" 같은 보도 날짜, "15일까지·15일부터·7일간"은 해당하지 않는다
 */
const ONE_DAY = new RegExp(
  `(?:(${REL_MONTH}|지난\\s*달|지난|오는)\\s*)?(?:(\\d{1,2})\\s*월\\s*)?(\\d{1,2})\\s*일${DOW}(?!\\s*(?:간|동안|까지|부터|에서|~|∼|〜|-|이후|이전|(?:전|후)(?![가-힣])|째|기준|[(（]|오전|오후|밝혔|전했|말했|발표했|공개했|설명했|알렸|[\\d.]))`,
  "g",
);
const EVENT_CONTEXT = /(단\s*하루|하루\s*(?:동안|만|한정)|개최|진행|할인|프로모션|행사|혜택|특가|세일|페스타|페스티벌)/;
/** 날짜가 행사가 아닌 일·행사의 끝을 말함 (종료·실적 발표·간담회·매장 오픈·마감 등) */
const NOT_EVENT = /(종료|끝나|끝난|끝낸|마무리|폐막|실적|발표|간담회|설명회|기자회견|공시|출시|오픈|개점|입점|선임|체결|협약|신청|응모|접수|모집|마감|제출|사전\s*예약|추첨|당첨)/;
const ONE_DAY_WINDOW = 30;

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
  /** 하루짜리 행사로 읽은 결과 */
  const oneDayKeys = new Set<Extracted>();

  lines.forEach((line, i) => {
    let rest = line; // 월이 있는 형식으로 읽은 부분을 지운 나머지 (일만 있는 형식 검사용)
    for (const m of line.matchAll(KO_RANGE)) {
      rest = rest.replace(m[0], " ");
      const [all, sy, sm, sd, ey, em, ed, edRel, edOnly] = m;
      const r = buildRange(
        sy ? +sy : undefined,
        +sm,
        +sd,
        ey ? +ey : undefined,
        // "11월 28일부터 14일까지"처럼 끝 날이 시작 날보다 작으면 다음 달 (다음 해가 아님)
        em ? +em : edRel || (edOnly && +edOnly < +sd) ? (+sm % 12) + 1 : undefined,
        ed ? +ed : +edOnly,
        base,
      );
      if (r) push(r, all, i);
    }
    for (const m of rest.matchAll(DAY_TO_MONTH)) {
      const [all, , sd, ey, em, ed] = m;
      rest = rest.replace(all, " ");
      // 시작 달: 끝 달과 같거나 (시작 날이 끝 날보다 크면) 그 전 달
      const endYear = ey ? +ey : inferYear(+em, +ed, base);
      const sm = +sd <= +ed ? +em : +em === 1 ? 12 : +em - 1;
      const sy = +sd <= +ed || +em !== 1 ? endYear : endYear - 1;
      const r = buildRange(sy, sm, +sd, endYear, +em, +ed, base);
      if (r) push(r, all, i);
    }
    for (const m of rest.matchAll(KO_DURATION)) {
      const [all, sy, sm, sd, rel, dayOnly, relDay, n, weeks, word] = m;
      const days = durationDays(n, weeks, word);
      if (days < 1 || days > 60) continue;
      let startIso: string | null = null;
      if (sm) {
        const y = sy ? +sy : inferYear(+sm, +sd, base);
        startIso = iso(y, +sm, +sd);
      } else if (opts.refDate && relDay) {
        startIso = relDay === "내일" ? addDaysIso(opts.refDate, 1) : opts.refDate;
      } else if (opts.refDate && dayOnly) {
        startIso = dayOnlyRange(+dayOnly, +dayOnly, rel, opts.refDate, false, days)?.start ?? null;
      }
      if (!startIso) continue;
      rest = rest.replace(all, " ");
      push({ start: startIso, end: addDaysIso(startIso, days - 1) }, all, i);
    }
    if (opts.refDate) {
      for (const m of rest.matchAll(DAY_RANGE)) {
        const [all, rel, sd, endRel, ed] = m;
        rest = rest.replace(all, " ");
        const r = dayOnlyRange(+sd, +ed, rel, opts.refDate, Boolean(endRel));
        if (r) push(r, all, i);
      }
      // "지난 1일부터 진행 중인 메가뷰티쇼는 오는 15일까지": 시작과 끝 사이에 다른 말이 낀 기간
      for (const m of rest.matchAll(SPLIT_DAY_RANGE)) {
        const [all, rel, sd, ed] = m;
        rest = rest.replace(all, " ");
        const r = dayOnlyRange(+sd, +ed, rel, opts.refDate);
        if (r) push(r, all, i);
      }
      for (const m of rest.matchAll(ONE_DAY)) {
        const r = oneDay(m, rest, opts.refDate);
        if (r) push(r, m[0], i, true);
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
  // 하루짜리로 읽은 날이 같은 글의 여러 날 기간 안에 들면 그 기간의 시작일일 뿐이다 ("내달 12일 개최" + "12일부터 나흘간")
  return out.filter(
    (x) => !oneDayKeys.has(x) || !out.some((y) => !oneDayKeys.has(y) && y.start <= x.start && x.start <= y.end),
  );

  function push(r: { start: string; end: string }, matched: string, i: number, single = false) {
    if (opts.refDate) {
      if (PAST_REF.test(lines[i].replace(ONGOING_START, " "))) return;
      if ((Date.parse(r.start) - Date.parse(opts.refDate)) / 86_400_000 > NEWS_MAX_AHEAD_DAYS) return;
    }
    const picked = pickTitle(lines, i, matched);
    const cancelled = CANCELLED.test(lines[i]) || CANCELLED.test(picked.title);
    const title = picked.title.replace(new RegExp(CANCELLED.source, "gi"), "").replace(/\s+/g, " ").trim();
    const key = `${r.start}|${r.end}|${title || opts.fallbackTitle}`;
    if (!(title || opts.fallbackTitle) || seen.has(key)) return;
    seen.add(key);
    const discount = discountNear(lines, i);
    const x: Extracted = {
      ...r,
      title: title || opts.fallbackTitle!,
      hasKeyword: picked.hasKeyword,
      snippet: lines[i].slice(0, 200),
      ...(cancelled ? { cancelled } : {}),
      ...(discount ? { discount } : {}),
    };
    if (single) oneDayKeys.add(x);
    out.push(x);
  }
}

/** ONE_DAY 일치 하나를 하루짜리 기간으로. 행사 문맥이 없거나, 지난 날이거나, 날짜를 정할 수 없으면 null */
function oneDay(m: RegExpMatchArray, line: string, refDate: string): { start: string; end: string } | null {
  const [all, rel, mo, d] = m;
  if (rel && /지난/.test(rel)) return null;
  const after = line.slice((m.index ?? 0) + all.length, (m.index ?? 0) + all.length + ONE_DAY_WINDOW);
  // 다른 날짜가 나오기 전까지만 본다 ("8일 실적 발표 후 15일 할인 행사"의 8일은 행사가 아님)
  const ctx = after.split(/\d{1,2}\s*(?:월|일)/)[0];
  if (!EVENT_CONTEXT.test(ctx) || NOT_EVENT.test(ctx)) return null;
  const [ry, rm] = refDate.split("-").map(Number);
  // 달 표시가 없으면 기사 달 ("오는"·"내달"은 dayOnlyRange가 다음 달로 넘김). 기사 달의 지난 날을 다음 달로 짐작하지는 않는다
  const day = mo ? iso(inferYear(+mo, +d, refDate), +mo, +d) : rel ? (dayOnlyRange(+d, +d, rel, refDate, false, 1)?.start ?? null) : iso(ry, rm, +d);
  // 기사 날짜보다 하루 넘게 앞이면 지난 일 (기사가 다음 날 실리는 경우만 봐줌)
  if (!day || day < addDaysIso(refDate, -1)) return null;
  return { start: day, end: day };
}

/** 줄 안에 기간 표현이 있는지 (다른 행사의 줄인지 가르는 용도) */
function hasRange(line: string): boolean {
  return Boolean(line.match(KO_RANGE) || line.match(KO_DURATION) || line.match(DAY_TO_MONTH) || line.match(EN_RANGE));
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

// ── 종료일만 있는 기사 ("오는 15일까지", "다음 달 5일까지", "내년 1월 4일까지", "12.15까지") ──

const END_ONLY = new RegExp(
  `(?:(${REL_MONTH}|내년)\\s*)?(?:오는\\s*)?(?:(\\d{4})\\s*년\\s*)?(?:(\\d{1,2})\\s*(?:월|[./])\\s*)?(\\d{1,2})\\s*일?${DOW}\\s*까지`,
  "g",
);
/** 행사가 이어진다는 말 (신청·응모 기한과 구분) */
const ONGOING = /(진행|열린|연다|열고|열어|이어|계속|운영|개최|펼친|펼쳐|선보|실시|할인|세일|특가|판매|혜택|만날\s*수|즐길\s*수|구매할\s*수)/;
/** 행사 기간이 아닌 기한 (신청·응모·접수 마감 등) */
const DEADLINE = /(신청|응모|접수|모집|마감|제출|사전\s*예약)/;

export interface EndOnly {
  /** 기사 날짜 (시작일은 모름: 적어도 이날 진행 중이라는 뜻) */
  start: string;
  end: string;
  snippet: string;
  cancelled?: boolean;
}

/**
 * 기간 없이 끝나는 날만 말하는 기사 문장("오는 15일까지 진행한다")에서 종료일을 읽는다. 기사 날짜가 있어야 한다.
 * 같은 줄에 온전한 기간이 있거나, 지난 행사·결과(PAST_REF)를 말하거나, 신청·응모 마감이거나,
 * 행사가 이어진다는 말(진행·할인 등)이 없으면 읽지 않는다. 종료일이 기사 날짜보다 앞이거나 60일 넘게 뒤면 버린다.
 * 시작일은 모르므로 start에는 기사 날짜를 넣는다. 자동 등록 근거로 쓰지 말 것 (승인 대기용).
 */
export function extractEndOnly(text: string, refDate: string): EndOnly[] {
  const out: EndOnly[] = [];
  const seen = new Set<string>();
  const [ry, rm] = refDate.split("-").map(Number);
  for (const raw of text.split(/\n+/)) {
    const line = raw.replace(TIME_OF_DAY, " ").replace(/\s+/g, " ").trim();
    if (!line || PAST_REF.test(line) || DEADLINE.test(line) || !ONGOING.test(line)) continue;
    if (extractEvents(line, refDate, { refDate, fallbackTitle: "-" }).length) continue;
    for (const m of line.matchAll(END_ONLY)) {
      const [, rel, y, mo, d] = m;
      // "1일부터 15일까지"의 끝처럼 앞에 시작이 붙은 것은 기간 표현이다 (위에서 못 읽었으면 건너뜀)
      if (/(?:~|∼|〜|-|부터)\s*$/.test(line.slice(0, m.index ?? 0))) continue;
      let year = y ? +y : rel === "내년" ? ry + 1 : ry;
      let month = mo ? +mo : rm;
      if (!mo && rel && /내달|다음/.test(rel)) month = rm + 1;
      if (month > 12) {
        month -= 12;
        year += 1;
      }
      let end = iso(year, month, +d);
      if (!end) continue;
      // 달 표시 없는 "5일까지"가 기사 날짜보다 앞이면 다음 달, 연도 없는 "1월 4일까지"가 앞이면 내년
      if (end < refDate && !y && !rel) end = mo ? iso(year + 1, month, +d) : iso(rm === 12 ? ry + 1 : ry, rm === 12 ? 1 : rm + 1, +d);
      if (!end || end < refDate || (Date.parse(end) - Date.parse(refDate)) / 86_400_000 > 60 || seen.has(end)) continue;
      seen.add(end);
      out.push({ start: refDate, end, snippet: line.slice(0, 200), ...(CANCELLED.test(line) ? { cancelled: true } : {}) });
    }
  }
  return out;
}

// ── 본문을 열었는데 기간을 못 찾은 이유 (진단용) ──

/** 날짜처럼 보이는 말 ("15일", "12월", "12.15") */
const DATEISH = /\d{1,2}\s*(?:월|일)|\d{1,2}\s*[./]\s*\d{1,2}/;
/** 기사 첫 문장의 "…라고 8일 밝혔다" 같은 보도 날짜 (행사 날짜가 아님) */
const REPORT_DATE = /\d{1,2}\s*일\s*(?:밝혔|전했|말했|발표했|공개했|설명했|알렸)/g;

export type NoRangeReason = "snippet 없음" | "날짜 없음" | "과거 언급" | "날짜 형식 모름";

/**
 * 기간을 하나도 못 읽은 발췌문의 이유와 샘플 줄 (날짜가 보이는 줄, 없으면 첫 줄).
 * - snippet 없음: 본문에서 행사 이름이 나온 문장을 못 찾음
 * - 날짜 없음: 이름 문장(과 다음 문장)에 날짜가 없음 ("8일 밝혔다" 같은 보도 날짜는 빼고 봄)
 * - 과거 언급: 날짜 줄이 모두 지난 행사·결과를 말함 (PAST_REF)
 * - 날짜 형식 모름: 날짜는 보이는데 기간으로 못 읽음
 */
export function diagnoseNoRange(snippet: string): { reason: NoRangeReason; sample?: string } {
  const lines = snippet
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  if (!lines.length) return { reason: "snippet 없음" };
  const dated = lines.filter((l) => DATEISH.test(l.replace(REPORT_DATE, " ")));
  if (!dated.length) return { reason: "날짜 없음", sample: lines[0] };
  const fresh = dated.filter((l) => !PAST_REF.test(l));
  if (!fresh.length) return { reason: "과거 언급", sample: dated[0] };
  return { reason: "날짜 형식 모름", sample: fresh[0] };
}

/** 진단 샘플: 날짜가 보이는 곳 주변 max자 */
export function shortSample(line: string, max = 80): string {
  const t = line.replace(/\s+/g, " ").trim();
  if (t.length <= max) return t;
  const at = t.replace(REPORT_DATE, (x) => " ".repeat(x.length)).search(DATEISH);
  const from = at < 0 ? 0 : Math.max(0, Math.min(at - Math.floor(max / 3), t.length - max));
  return t.slice(from, from + max);
}
