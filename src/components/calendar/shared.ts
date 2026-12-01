import type { CSSProperties } from "react";
import type { CategoryId } from "@/data/types";

export function catVar(c: CategoryId) {
  return `var(--cat-${c})`;
}

export function eventColorStyle(category: CategoryId = "marketplace"): CSSProperties {
  const color = catVar(category);
  return {
    "--c": color,
    backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`,
  } as CSSProperties;
}
