import type { CSSProperties } from "react";
import type { Brand, CategoryId } from "@/data/types";

export function catVar(c: CategoryId) {
  return `var(--cat-${c})`;
}

/** 브랜드 강조색 (globals.css의 --brand-0 ~ --brand-9, 라이트/다크 따로 정의) */
export const BRAND_ACCENTS = Array.from({ length: 10 }, (_, i) => `var(--brand-${i})`);

function hash(s: string): number {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (Math.imul(h, 31) + s.charCodeAt(i)) >>> 0;
  return h;
}

/**
 * 브랜드별 강조색. id 해시로 고르되, 같은 카테고리 안에서는 겹치지 않게 비어 있는 색으로 밀어낸다
 * (보폭 3 = 팔레트 길이 10과 서로소라 비슷한 색끼리 붙지 않음). 카테고리 안 색이 다 차면 해시 그대로.
 */
export function brandAccents(brands: Brand[]): Record<string, string> {
  const n = BRAND_ACCENTS.length;
  const used: Record<string, Set<number>> = {};
  const out: Record<string, string> = {};
  for (const b of brands) {
    const set = (used[b.category] ??= new Set());
    let idx = hash(b.id) % n;
    for (let step = 0; step < n && set.has(idx); step++) idx = (idx + 3) % n;
    set.add(idx);
    out[b.id] = BRAND_ACCENTS[idx];
  }
  return out;
}

/** --c: 카테고리색(배경 틴트·예상 점선), --a: 브랜드 강조색(왼쪽 선·라벨) */
export function eventColorStyle(category: CategoryId = "marketplace", accent?: string): CSSProperties {
  const color = catVar(category);
  return {
    "--c": color,
    "--a": accent ?? color,
    backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`,
  } as CSSProperties;
}
