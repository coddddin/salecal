/**
 * 공지·기사 본문에서 "얼마나 할인하는지"를 짧은 한국어 문구로 뽑는다. 규칙 기반(무료).
 * 예: "최대 70%", "최대 80% · 장바구니 쿠폰 10%", "30% 할인", "1+1"
 *
 * 원칙
 * - "최대 N%"(N 1~99) 중 가장 큰 값을 먼저 쓰고, 쿠폰 문구가 있으면 하나만 덧붙인다.
 * - 할인이 아닌 퍼센트(성장률·점유율·증가 등)와 과거·결과 문장(PAST_REF: 거래액·매출·기록 …)은 무시한다.
 * - 적립·포인트는 다른 할인 정보가 전혀 없을 때만 쓴다.
 */
import { PAST_REF } from "./past-ref";

type Kind = "max" | "plain" | "coupon" | "point";
interface Hit {
  kind: Kind;
  n: number;
  /** coupon: 장바구니 / 추가 / 중복 중 하나 (없으면 빈 문자열) */
  label: string;
}

/** 퍼센트 앞에 이런 말이 붙으면 할인이 아니다 ("성장률 22%", "점유율은 약 30%") */
const NOT_DISCOUNT_BEFORE = /(성장률|증가율|감소율|신장률|점유율|비중|이익률|수익률|달성률|응답률|수수료율?|금리|이자율?|비율|확률)[^.\d]{0,4}$/;
/** 퍼센트 뒤에 이런 말이 붙으면 할인이 아니다 ("30% 증가", "22% 성장") */
const NOT_DISCOUNT_AFTER = /^\s*(?:p\b|포인트\s*(?:증가|상승|하락)|(?:이상\s*)?(?:증가|늘|성장|신장|상승|하락|감소|줄|급증|급감|확대|개선)|↑|↓|▲|▼|의\s*(?:점유|비중))/;
const POINT_BEFORE = /(적립금?|포인트|페이백|캐시백)\s*(?:최대\s*)?(?:약\s*)?$/;
const POINT_AFTER = /^\s*(?:까지\s*)?(?:적립|포인트|페이백|캐시백)/;
const COUPON_BEFORE = /쿠폰\s*(?:최대\s*)?$/;
const COUPON_AFTER = /^\s*(?:추가\s*|중복\s*)?(?:할인\s*)?(?:쿠폰|coupon)/i;
const MAX_BEFORE = /(?:최대\s*(?:약\s*)?|up\s+to\s*|[~∼〜]\s*)$/i;
const MAX_AFTER = /^\s*까지/;
const PLAIN_AFTER = /^\s*(?:할인|세일|특가|sale\b|off\b|dc\b)/i;
const PLAIN_BEFORE = /(?:할인율?|세일|특가)\s*(?:최대\s*)?(?:약\s*)?$/;
const LABEL = /(장바구니|추가|중복)/;

/** 퍼센트 하나가 어떤 종류의 말인지 (할인이 아니면 null) */
function classify(before: string, after: string, n: number): Hit | null {
  if (n < 1 || n > 99) return null;
  if (NOT_DISCOUNT_BEFORE.test(before) || NOT_DISCOUNT_AFTER.test(after)) return null;
  if (POINT_BEFORE.test(before) || POINT_AFTER.test(after)) return { kind: "point", n, label: "" };
  const maxBefore = MAX_BEFORE.test(before);
  // "최대 70% 할인 쿠폰"은 쿠폰이 아니라 최대 할인율 안내
  if (COUPON_BEFORE.test(before) || (COUPON_AFTER.test(after) && !maxBefore)) {
    const near = `${before.slice(-8)} ${after.slice(0, 8)}`.match(LABEL);
    return { kind: "coupon", n, label: near?.[1] ?? "" };
  }
  if (maxBefore || MAX_AFTER.test(after)) return { kind: "max", n, label: "" };
  if (PLAIN_AFTER.test(after) || PLAIN_BEFORE.test(before)) return { kind: "plain", n, label: "" };
  return null;
}

/** 문장 단위로 나눈다 (줄바꿈, 마침표 뒤 공백) */
function sentences(text: string): string[] {
  return text
    .split(/\n+/)
    .flatMap((line) => line.split(/(?<=[.!?。])\s+/))
    .map((s) => s.trim())
    .filter(Boolean);
}

const PERCENT = /(?<![\d.])(\d{1,2})\s*(?:%|퍼센트)(?!\d)/g;

export function extractDiscount(text: string): string | undefined {
  const hits: Hit[] = [];
  let onePlusOne = false;
  let half = false;
  for (const s of sentences(text)) {
    if (PAST_REF.test(s)) continue;
    for (const m of s.matchAll(PERCENT)) {
      const i = m.index ?? 0;
      const decimalAfter = /^\.\d/.test(s.slice(i + m[0].length));
      if (decimalAfter) continue;
      const hit = classify(s.slice(Math.max(0, i - 12), i), s.slice(i + m[0].length, i + m[0].length + 14), Number(m[1]));
      if (hit) hits.push(hit);
    }
    if (/반값(?!\s*(?:택배|배송))/.test(s)) half = true;
    if (/(?<![\d+])1\s*\+\s*1(?![\d+])/.test(s)) onePlusOne = true;
  }
  if (half) hits.push({ kind: "max", n: 50, label: "" });

  const top = (kind: Kind) => hits.filter((h) => h.kind === kind).sort((a, b) => b.n - a.n)[0];
  const maxHit = top("max");
  const plain = hits.filter((h) => h.kind === "plain");
  const plainTop = top("plain");

  let main: string | undefined;
  let mainN = 0;
  if (maxHit) {
    mainN = Math.max(maxHit.n, plainTop?.n ?? 0);
    main = `최대 ${mainN}%`;
  } else if (plainTop) {
    mainN = plainTop.n;
    // 서로 다른 할인율이 여러 개면 가장 큰 값을 "최대"로
    main = new Set(plain.map((h) => h.n)).size > 1 ? `최대 ${mainN}%` : `${mainN}% 할인`;
  } else if (onePlusOne) {
    main = "1+1";
  }

  const couponHit = top("coupon");
  // 같은 숫자의 쿠폰은 최대 할인율 안내와 같은 말이므로 덧붙이지 않는다
  const coupon = couponHit && couponHit.n !== mainN ? `${couponHit.label ? `${couponHit.label} ` : ""}쿠폰 ${couponHit.n}%` : undefined;

  const parts = [main, coupon].filter((x): x is string => Boolean(x));
  if (!parts.length) {
    const point = top("point");
    if (point) parts.push(`${point.n}% 적립`);
  }
  const out = parts.join(" · ");
  return out ? out.slice(0, 40) : undefined;
}
