/** 영어로 수집된 행사명을 한국어로 보여주기 위한 표시용 변환 (저장된 데이터는 그대로 둔다) */
const NAMES: [RegExp, string][] = [
  [/\bLunar New Year Sale\b/gi, "설날 할인"],
  [/\bWinter Sale\b/gi, "겨울 할인"],
  [/\bSpring Sale\b/gi, "봄 할인"],
  [/\bSummer Sale\b/gi, "여름 할인"],
  [/\b(?:Autumn|Fall) Sale\b/gi, "가을 할인"],
  [/\bNext Fest\b/gi, "넥스트 페스트"],
  [/\bBlack Friday\b/gi, "블랙프라이데이"],
];

/**
 * 끝의 4자리 연도를 떼고 알려진 영어 세일 이름을 한국어로 바꾼다.
 * 영문이 없는 제목(한국어 등)과 모르는 제목은 그대로 둔다.
 */
export function displayTitle(title: string): string {
  if (!/[A-Za-z]/.test(title)) return title;
  let out = title.replace(/\s+(?:19|20)\d{2}$/, "").trim();
  for (const [re, ko] of NAMES) out = out.replace(re, ko);
  return out || title;
}

/**
 * 달력 막대처럼 좁은 곳에 넣는 짧은 제목.
 * 브랜드 이름은 막대에 따로 표시하므로 제목 앞의 브랜드명과 끝의 "세일"을 떼어
 * 잘리는 글자를 줄인다. 떼고 남는 게 너무 짧으면 원래 제목을 쓴다.
 */
export function shortTitle(title: string, brandName?: string): string {
  let out = displayTitle(title).trim();
  if (brandName && out.startsWith(brandName)) out = out.slice(brandName.length).trim();
  const stripped = out.replace(/\s*(세일|할인|페스타|프로모션)$/, "").trim();
  if (stripped.length >= 2) out = stripped;
  return out || displayTitle(title);
}
