import type { CSSProperties } from "react";
import { BRAND_BY_ID } from "@/data/brands";
import type { CategoryId, SaleEvent } from "@/data/types";

export function catVar(c: CategoryId) {
  return `var(--cat-${c})`;
}

export function eventColorStyle(e: SaleEvent): CSSProperties {
  const color = catVar(BRAND_BY_ID[e.brandId]?.category ?? "marketplace");
  return {
    "--c": color,
    backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`,
  } as CSSProperties;
}
