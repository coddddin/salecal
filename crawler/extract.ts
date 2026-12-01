/**
 * 공지 본문 텍스트에서 "행사명 + 기간"을 뽑는다. 규칙 기반(무료).
 * 지원 형식 예:
 *   12.1(화) ~ 12.7(월) · 12월 1일 ~ 7일 · 2026.12.01 - 2026.12.07 · 12/1~12/7
 *   December 18 - January 5 · Dec 18, 2026 – Jan 5, 2027
 */

export interface Extracted {
  title: string;
  start: string;
  end: string;
  /** 날짜가 나온 원문 줄 (관리자 확인용) */
  snippet: string;
  /** 제목에 세일 관련 단어가 있는지 */
  hasKeyword: boolean;
}

const KEYWORD = /(세일|할인|특가|페스타|페스티벌|위크|데이|기획전|블랙\s*프라이데이|클리어런스|빅\s*세일|sale|festival|fest|week|black\s*friday|deal)/i;

const DOW = "(?:\\s*[(（]\\s*[월화수목금토일]\\s*[)）])?";
// 연도(선택) + 월 + 일
const KO_DATE = `(?:(\\d{4})\\s*[.\\-/년]\\s*)?(\\d{1,2})\\s*[.\\-/월]\\s*(\\d{1,2})\\s*일?${DOW}`;
const SEP = "\\s*(?:~|∼|〜|–|—|-|부터)\\s*";
// 끝 날짜: 전체 형식 또는 "7일"처럼 일만
const KO_RANGE = new RegExp(`${KO_DATE}${SEP}(?:${KO_DATE}|(\\d{1,2})\\s*일${DOW})`, "g");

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

export function extractEvents(text: string, today: string): Extracted[] {
  const lines = text
    .split(/\n+/)
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const out: Extracted[] = [];
  const seen = new Set<string>();

  lines.forEach((line, i) => {
    for (const m of line.matchAll(KO_RANGE)) {
      const [all, sy, sm, sd, ey, em, ed, edOnly] = m;
      const r = buildRange(
        sy ? +sy : undefined,
        +sm,
        +sd,
        ey ? +ey : undefined,
        em ? +em : undefined,
        ed ? +ed : +edOnly,
        today,
      );
      if (r) push(r, all, i);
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
        today,
      );
      if (r) push(r, all, i);
    }
  });
  return out;

  function push(r: { start: string; end: string }, matched: string, i: number) {
    const { title, hasKeyword } = pickTitle(lines, i, matched);
    const key = `${r.start}|${r.end}|${title}`;
    if (!title || seen.has(key)) return;
    seen.add(key);
    out.push({ ...r, title, hasKeyword, snippet: lines[i].slice(0, 200) });
  }
}
