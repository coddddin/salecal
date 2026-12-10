/**
 * 기사 문장에서 "새 행사 이름"을 뽑는다. 규칙 기반(무료).
 * 예: "G마켓, 12월 '월첫세일' 진행…최대 50% 할인" → 월첫세일
 *     "지마켓 월첫세일 1~3일" (따옴표 없이 브랜드 + 이름 + 날짜) → 월첫세일
 *
 * 원칙
 * - 따옴표('…', "…", ‘…’, “…”, 「…」, 『…』, <…> 등) 안의 말 중
 *   ① 마지막 낱말이 세일 단어로 끝나거나(월첫세일, 빅스마일데이, 쇼핑 대전)
 *   ② 바로 뒤에 "진행·개최·연다·선보인다·오픈"이 오는 것만 행사 이름으로 본다.
 *   ("AI 쇼핑 비서"처럼 세일 단어가 중간에만 있으면 행사가 아님)
 * - 따옴표가 없으면 "<브랜드> <이름> <날짜·진행>" 꼴만 본다 (이름은 세일 단어로 끝나야 함).
 * - 정리: 앞의 브랜드명, 앞뒤의 연도·월·날짜 낱말("2026", "12월", "1~3일")을 지우고 공백을 하나로.
 *   "연말"·"겨울"처럼 뜻 있는 말은 남긴다. 20자 넘으면 버린다.
 * - "세일", "할인", "특가", "이벤트"처럼 흔한 말만 있으면 버린다.
 */

export interface SaleName {
  /** 정리한 행사 이름 (예: "월첫세일") */
  name: string;
  /** 이름이 나온 문장 (날짜를 찾고 관리자가 확인하는 데 쓴다) */
  sentence: string;
}

/** 이름의 마지막 낱말이 이것으로 끝나야 세일 행사로 본다 */
const END_KEYWORD =
  /(세일|할인|할인전|특가|특가전|페스타|페스티벌|페스티발|축제|위크|위크엔드|데이(?!터)|기획전|블프|블랙\s*프라이데이|대전|클리어런스|빅딜|십일절|sale|week|day|festa|festival|fest|deal)$/i;
/** 이름 어딘가에 있으면 세일과 관련된 말 (동사가 뒤따를 때 참고) */
const ANY_KEYWORD = /(세일|할인|특가|페스타|페스티벌|축제|위크|데이(?!터)|기획전|블프|블랙\s*프라이데이|대전|쇼핑|클리어런스|딜|sale|week|day|fest|deal)/i;
/** 이름 바로 뒤에 오면 행사로 보는 말 */
const EVENT_VERB = /^\s*(?:을|를|이|가|은|는|도)?\s*(?:진행|개최|연다|열어|열고|열며|연다고|선보인다|선보여|선보이며|선보이고|오픈|실시|돌입)/;
/** 행사가 아닌 것 (서비스·기능·매장 출시 등) */
const NOT_EVENT =
  /(비서|서비스|챗봇|기능|플랫폼|멤버십|앱|매장|스토어|센터|카드|요금제|출시|모델|광고|캠페인|협약|업무|공모|채용|사회공헌|기부|데이터|연구소|전문관|전용관|팝업|(?:^| )랩$|관$|몰$)/;
/** 흔한 말만 있으면 행사 이름이 아님 */
const GENERIC_ONLY =
  /^(?:최대|특별|깜짝|파격|대규모|대대적|역대급|역대|초|초특가|연중|최저가|단독|추가|반값|대박|빅|파격적|할인|세일|특가|이벤트|행사|프로모션|쿠폰|혜택|기획전|대전|쇼핑|할인전|특가전|데이|위크)+$/;
/** 앞뒤에서 지우는 날짜 낱말 */
const DATE_TOKEN =
  /^(?:\d{2,4}년?|\d{1,2}월|\d{1,2}일|\d{1,2}[./]\d{1,2}|\d{1,2}\s*[~∼〜-]\s*\d{1,2}일?|\d{1,2}일?(?:부터|까지)|올해|이번|이달|이번달|내달|다음달|오는|\([월화수목금토일]\))$/;
/** 연도 낱말 ("26", "2026", "'26", "2026년") */
const YEAR_TOKEN = /^['‘’]?(?:\d{2}|20\d{2})년?$/;
/**
 * 문장 조각으로 보이는 말 (예: "어워즈 공개하고 연말 세일").
 * 마지막이 아닌 낱말이 연결 어미(-하고, -하며, -되는 …)나 조사(-에서, -으로 …)로 끝나면 행사 이름이 아니라 문장의 일부다.
 * 행사 이름에 이런 낱말이 들어가는 일은 거의 없어 보수적으로 이것만 거른다.
 */
const FRAGMENT_WORD = /(?:하고|하며|하면|해서|하여|되고|되며|되면|하는|되는|하던|했던|했고|이고|이며|에서|으로|에게|한테|부터|까지)$/;
/** 낱말이 이보다 많으면 이름이 아니라 문장 */
const MAX_NAME_WORDS = 5;
function isFragment(name: string): boolean {
  const words = name.split(" ").filter(Boolean);
  if (words.length > MAX_NAME_WORDS) return true;
  return words.slice(0, -1).some((w) => w.length >= 3 && FRAGMENT_WORD.test(w));
}
/** 할인율·금액이 들어간 말은 행사 이름이 아니라 혜택 설명 */
const AMOUNT = /\d+\s*(?:%|％|원|만\s*원|개|종|억|배)/;
/** 문장 끝(인용한 말) */
const SPEECH_END = /(다|요|죠|니다|까)$/;
/** 날짜가 시작되는 모양 (따옴표 없는 이름 뒤) */
const DATE_AHEAD = String.raw`(?:\d{1,2}\s*(?:~|∼|〜|-|부터|일|월|\.|/)|(?:이달|이번\s*달|내달|다음\s*달|오는)\s*\d)`;

const QUOTES: [string, string][] = [
  ["'", "'"],
  ['"', '"'],
  ["‘", "’"],
  ["“", "”"],
  ["「", "」"],
  ["『", "』"],
  ["<", ">"],
  ["〈", "〉"],
  ["《", "》"],
  ["＜", "＞"],
];

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const QUOTE_RE = new RegExp(
  QUOTES.map(([o, c]) => `${esc(o)}([^${esc(o)}${esc(c)}\\n]{1,40})${esc(c)}`).join("|"),
  "g",
);

/** 문장 단위로 나눈다 (줄바꿈, 마침표·물음표·느낌표 뒤 공백) */
function sentencesOf(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((l) => l.split(/(?<=[.!?。])\s+/))
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter(Boolean);
}

/**
 * 행사 이름을 정리한다. 행사 이름이 아니면 null.
 * strict = 따옴표 없이 찾은 이름이거나 동사가 뒤따르지 않음 → 마지막 낱말이 세일 단어로 끝나야 함
 */
export function normalizeSaleName(raw: string, brandAliases: string[], opts: { verb?: boolean } = {}): string | null {
  let s = raw
    .replace(/\s+/g, " ")
    .replace(/^[\s·,.!?…~\-–—:：|/]+|[\s·,.!?…~\-–—:：|/]+$/g, "")
    .trim();
  const aliases = [...brandAliases].filter(Boolean).sort((a, b) => b.length - a.length);
  // 앞의 브랜드명 지우기 (붙어 있는 말은 이름의 일부: "컬리푸드페스타"의 "컬리"는 남긴다)
  for (let changed = true; changed; ) {
    changed = false;
    for (const a of aliases) {
      const m = s.match(new RegExp(`^${esc(a)}(?:의)?(?:[\\s·,]+|$)`, "i"));
      if (m) {
        s = s.slice(m[0].length).trim();
        changed = true;
      }
    }
    // 앞뒤의 날짜 낱말 지우기
    const tokens = s.split(" ").filter(Boolean);
    while (tokens.length && DATE_TOKEN.test(tokens[0])) {
      tokens.shift();
      changed = true;
    }
    while (tokens.length && DATE_TOKEN.test(tokens[tokens.length - 1])) {
      tokens.pop();
      changed = true;
    }
    s = tokens.join(" ");
  }
  // 가운데 낀 연도 낱말 지우기 ("무진장 26 겨울 블프" → "무진장 겨울 블프")
  const words = s.split(" ");
  if (words.length > 1) s = words.filter((w) => !YEAR_TOKEN.test(w)).join(" ");
  if (s.length < 2 || s.length > 20) return null;
  if (isFragment(s)) return null;
  if (AMOUNT.test(s) || NOT_EVENT.test(s) || SPEECH_END.test(s)) return null;
  if (GENERIC_ONLY.test(s.replace(/\s+/g, ""))) return null;
  if (/^\d+$/.test(s.replace(/\s+/g, ""))) return null;
  const last = s.split(" ").pop()!;
  if (END_KEYWORD.test(last) || END_KEYWORD.test(s)) return s;
  // 세일 단어로 끝나지 않으면 "진행·개최…"가 바로 뒤따를 때만 (예: '메가 찬스' 진행)
  if (opts.verb) return s;
  return null;
}

/**
 * 글(기사 제목·요약·본문 발췌)에서 행사 이름을 찾는다. 같은 문장에서 같은 이름은 한 번만.
 * brandAliases: 이 브랜드를 부르는 이름들 (앞에 붙은 브랜드명을 지우고, 따옴표 없는 "<브랜드> <이름> <날짜>"를 찾는 데 씀)
 */
export function extractSaleNames(text: string, brandAliases: string[]): SaleName[] {
  const out: SaleName[] = [];
  const seen = new Set<string>();
  const push = (name: string | null, sentence: string) => {
    if (!name) return;
    const key = `${name.replace(/\s+/g, "").toLowerCase()}|${sentence}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push({ name, sentence });
  };
  const aliases = brandAliases.filter((a) => a.trim().length >= 2);
  const unquoted = aliases.length
    ? new RegExp(
        `(?:^|[^가-힣A-Za-z0-9])(?:${aliases.map(esc).join("|")})(?:은|는|이|가|도|의)?[\\s,·]+` +
          // 이름: 낱말 1~4개, 마지막 낱말이 세일 단어로 끝남 (날짜 낱말이 앞에 있어도 정리 단계에서 지움)
          `((?:[가-힣A-Za-z0-9~∼.]+\\s+){0,3}?[가-힣A-Za-z0-9]*?${END_KEYWORD.source.replace(/\$$/, "")})` +
          `(?:을|를|이|가|은|는|도)?(?=\\s*,?\\s*(?:${DATE_AHEAD}|${EVENT_VERB.source.replace(/^\^\\s\*/, "")}))`,
        "gi",
      )
    : null;

  for (const sentence of sentencesOf(text)) {
    for (const m of sentence.matchAll(QUOTE_RE)) {
      const inner = m.slice(1).find((g) => g !== undefined);
      if (!inner) continue;
      const after = sentence.slice((m.index ?? 0) + m[0].length);
      const verb = EVENT_VERB.test(after);
      if (!verb && !ANY_KEYWORD.test(inner)) continue;
      push(normalizeSaleName(inner, aliases, { verb }), sentence);
    }
    if (unquoted) {
      // 따옴표 안은 이미 봤으므로 표시로 바꾸고 찾는다 (브랜드명과 따옴표 뒤 말이 붙어 보이지 않게)
      const plain = sentence.replace(QUOTE_RE, " ‖ ");
      for (const m of plain.matchAll(unquoted)) push(normalizeSaleName(m[1], aliases), sentence);
    }
  }
  return out;
}

/** 이름 비교용 (공백·대소문자 무시) */
export const nameKey = (s: string) => s.replace(/\s+/g, "").toLowerCase();

// ── 이름 정규화·병합 ──

/**
 * 같은 행사의 다른 이름 (공백·대소문자를 지운 모양 기준, 위에서부터 바꾼다).
 * 예: 블프 = 블랙프라이데이, 에블프 = 에이블리 블랙프라이데이
 */
const NAME_ALIASES: [RegExp, string][] = [
  [/에블프/g, "에이블리블랙프라이데이"],
  [/blackfriday|블프/g, "블랙프라이데이"],
];
/** 계절 낱말 → 대표 말 (이름 속 순서와 상관없이 한정어로 따로 비교) */
const SEASONS: [RegExp, string][] = [
  [/겨울|윈터|winter/g, "겨울"],
  [/여름|썸머|서머|summer/g, "여름"],
  [/가을|autumn/g, "가을"],
  [/스프링|spring|봄(?!맞이)/g, "봄"],
];
/** 이 말만 남으면 이름의 몸통이 아니라 흔한 세일 말 (브랜드명을 떼지 않고 붙여 둔다) */
const GENERIC_CORE = /^(?:세일|할인|특가|블랙프라이데이|정기세일|빅세일|페스타|페스티벌|이벤트|행사|데이|위크|sale)+$/;
/** 뒤에 붙어도 같은 행사로 보는 말 ("집요한세일 블랙프라이데이" ≈ "집요한세일", "무진장 겨울 블프" ≈ "무진장 겨울") */
const SAME_SALE_SUFFIX = /블랙프라이데이$/;

export interface CanonName {
  /** 연도·계절·월·브랜드명을 뗀 몸통 (공백 없음, 소문자, 별칭 통일) */
  core: string;
  /** 비교용 몸통: core에서 "블랙프라이데이" 꼬리를 뗀 것 (남는 게 2자 미만이면 core) */
  stem: string;
  /** 한정어: 계절("겨울")·월("5월"). 정렬됨 */
  quals: string[];
  /** 키 (stem + 한정어) */
  key: string;
}

const squash = (s: string) => s.replace(/\s+/g, "").toLowerCase();

/**
 * 행사 이름을 비교용 모양으로 바꾼다.
 * - 연도 낱말("26", "2026년")을 지우고, 괄호 속 말은 월("5월")이면 한정어로, 아니면 버린다 (괄호 속 별칭은 knownNameVariants가 따로 본다)
 * - 별칭 통일(블프 → 블랙프라이데이), 계절 낱말은 순서와 상관없이 한정어로 ("무진장 26 겨울 블프" ≈ "겨울 무진장 블랙프라이데이")
 * - 앞의 브랜드명은 떼되, 떼고 나면 흔한 말만 남는 경우("올영세일", "에이블리 블랙프라이데이")는 붙여 둔다.
 *   반대로 흔한 말만 있는 이름("블랙프라이데이")에는 브랜드 대표 이름을 붙인다 → 둘이 같은 키
 */
export function canonicalName(name: string, brandAliases: string[] = []): CanonName {
  const quals = new Set<string>();
  const monthQual = (w: string) => {
    const m = w.trim().match(/^(\d{1,2})\s*월$/);
    if (m) quals.add(`${Number(m[1])}월`);
    return Boolean(m);
  };
  let s = name.replace(/[(（[]([^)）\]]*)[)）\]]/g, (_, inner: string) => {
    monthQual(inner);
    return " ";
  });
  s = squash(
    s
      .replace(/['"‘’“”「」『』<>〈〉《》＜＞]/g, " ")
      .split(/\s+/)
      .filter((w) => w && !YEAR_TOKEN.test(w) && !monthQual(w))
      .join(""),
  );
  for (const [re, to] of NAME_ALIASES) s = s.replace(re, to);
  for (const [re, label] of SEASONS) {
    const next = s.replace(re, "");
    if (next !== s) {
      quals.add(label);
      s = next;
    }
  }
  const aliases = brandAliases.map(squash).filter((a) => a.length >= 2);
  const sorted = [...aliases].sort((a, b) => b.length - a.length);
  for (let changed = true; changed; ) {
    changed = false;
    for (const a of sorted) {
      if (!s.startsWith(a)) continue;
      const rest = s.slice(a.length).replace(/^의/, "");
      if (rest.length >= 1 && !GENERIC_CORE.test(rest)) {
        s = rest;
        changed = true;
      }
    }
  }
  if (aliases.length && GENERIC_CORE.test(s)) s = aliases[0] + s;
  const core = s;
  const cut = core.replace(SAME_SALE_SUFFIX, "");
  const stem = cut.length >= 2 ? cut : core;
  const q = [...quals].sort();
  return { core, stem, quals: q, key: `${stem}|${q.join(",")}` };
}

/** 한정어가 맞는 정도: 2 = 같음, 1 = 한쪽이 없거나 겹침(어울림), 0 = 서로 다름 */
export function qualsMatch(a: CanonName, b: CanonName): 0 | 1 | 2 {
  if (a.quals.join(",") === b.quals.join(",")) return 2;
  if (!a.quals.length || !b.quals.length) return 1;
  return a.quals.some((q) => b.quals.includes(q)) ? 1 : 0;
}

/** 같은 행사로 보이는지 (몸통이 같고 한정어가 어울림) */
export function sameSale(a: CanonName, b: CanonName): boolean {
  return a.stem.length >= 2 && a.stem === b.stem && qualsMatch(a, b) > 0;
}

/**
 * 알려진 행사 이름(과거 기록·패턴·감시 중인 이름·일정 제목)의 비교용 모양들.
 * "겨울 정기세일 (더 세일)"이면 "겨울 정기세일"과 괄호 속 "더 세일" 둘 다 이 행사를 가리킨다.
 */
export function knownNameVariants(name: string, brandAliases: string[] = []): CanonName[] {
  const out = [canonicalName(name, brandAliases)];
  for (const m of name.matchAll(/[(（]([^)）]+)[)）]/g)) {
    if (!/^\s*\d{1,2}\s*월\s*$/.test(m[1])) out.push(canonicalName(m[1], brandAliases));
  }
  return out.filter((c) => c.stem.length >= 2);
}

/** 이름이 알려진 이름(괄호 속 별칭 포함)과 같은 행사인지 */
export function sameAsKnown(name: string | CanonName, known: string, brandAliases: string[] = []): boolean {
  const c = typeof name === "string" ? canonicalName(name, brandAliases) : name;
  return knownNameVariants(known, brandAliases).some((v) => sameSale(c, v));
}

/**
 * 이름과 같은 행사로 보이는 알려진 이름. 한정어가 정확히 같은 것을 먼저, 그다음 목록 순서(앞이 우선).
 * 예: "무진장 26 겨울 블프" → ["무진장", "무진장 겨울", "무진장 여름"] 중 "무진장 겨울". 없으면 undefined.
 */
export function matchKnownName(name: string | CanonName, known: string[], brandAliases: string[] = []): string | undefined {
  const c = typeof name === "string" ? canonicalName(name, brandAliases) : name;
  let best: string | undefined;
  let bestScore = 0;
  for (const k of known) {
    for (const v of knownNameVariants(k, brandAliases)) {
      if (!sameSale(c, v)) continue;
      const score = qualsMatch(c, v);
      if (score > bestScore) {
        best = k;
        bestScore = score;
      }
    }
  }
  return best;
}

/**
 * 같은 브랜드에서 찾은 이름들을 같은 행사끼리 묶는다 (많이 나온 이름부터 대표로).
 * 한정어가 없는 이름("무진장 블프")은 몸통이 같은 묶음("무진장 겨울 블프")이 하나뿐이면 거기에 붙고,
 * 여러 개(겨울·여름)면 어느 쪽인지 몰라 따로 둔다.
 */
export function groupSameSales<T extends { name: string; weight: number }>(items: T[], brandAliases: string[] = []): { canon: CanonName; members: T[] }[] {
  const withCanon = items.map((it) => ({ it, c: canonicalName(it.name, brandAliases) }));
  // 한정어가 있는 이름을 먼저 대표로 세운다 (한정어 없는 이름이 대표가 되면 겨울·여름이 한 묶음이 될 수 있음)
  withCanon.sort((a, b) => Number(!a.c.quals.length) - Number(!b.c.quals.length) || b.it.weight - a.it.weight);
  const groups: { canon: CanonName; members: T[] }[] = [];
  for (const { it, c } of withCanon) {
    const fits = groups.filter((g) => sameSale(c, g.canon) && g.members.every((m) => sameSale(c, canonicalName(m.name, brandAliases))));
    const exact = fits.filter((g) => qualsMatch(c, g.canon) === 2);
    const g =
      exact.length === 1
        ? exact[0]
        : fits.length === 1 || (fits.length > 1 && c.quals.length)
          ? fits.sort((a, b) => qualsMatch(c, b.canon) - qualsMatch(c, a.canon))[0]
          : undefined;
    if (g) g.members.push(it);
    else groups.push({ canon: c, members: [it] });
  }
  return groups;
}

/**
 * 기사 본문에서 이 행사를 찾을 때 쓸 검색어들: 기사에 나온 모양 + 연도 뺀 모양 + 블프/블랙프라이데이 바꾼 모양
 */
export function nameSearchVariants(forms: string[]): string[] {
  const out = new Set<string>();
  for (const f of forms) {
    const base = f
      .split(/\s+/)
      .filter((w) => w && !YEAR_TOKEN.test(w))
      .join(" ");
    for (const x of [f, base]) {
      out.add(x);
      if (/블프/.test(x)) out.add(x.replace(/블프/g, "블랙프라이데이"));
      if (/블랙\s*프라이데이/.test(x)) out.add(x.replace(/블랙\s*프라이데이/g, "블프"));
    }
  }
  return [...out].filter((x) => squash(x).length >= 2);
}

/**
 * 기사 본문에서 이 행사 문장을 찾을 검색어 (articleSnippets용). nameSearchVariants에 더해
 * 브랜드 이름이 앞에 붙은 이름("롯데백화점 정기세일", "에이블리 블랙프라이데이")은 본문에서 떨어져 나오는 일이 많아
 * ("롯데백화점은 오는 21일까지 정기세일을…") 브랜드 이름과 나머지가 한 문장에 모두 있으면 찾는다.
 * 나머지만으로 찾지는 않는다 (흔한 말이면 다른 회사 문장이 섞임).
 */
export function nameMatchers(forms: string[], brandAliases: string[]): (string | string[])[] {
  const variants = nameSearchVariants(forms);
  const out: (string | string[])[] = [...variants];
  const seen = new Set<string>();
  const aliases = brandAliases.filter((a) => squash(a).length >= 2).sort((a, b) => b.length - a.length);
  for (const v of variants) {
    const sv = squash(v);
    for (const a of aliases) {
      const sa = squash(a);
      if (!sv.startsWith(sa)) continue;
      const rest = sv.slice(sa.length);
      if (rest.length >= 2 && !seen.has(`${sa}|${rest}`)) {
        seen.add(`${sa}|${rest}`);
        // 같은 브랜드의 다른 이름으로도 (기사 제목은 "에이블리", 본문은 "에이블리코퍼레이션")
        for (const b of aliases) out.push([squash(b), rest]);
      }
      break;
    }
  }
  return out;
}
