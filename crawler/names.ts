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
  if (s.length < 2 || s.length > 20) return null;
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
