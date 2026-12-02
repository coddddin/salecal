"use client";

import { Check, Rss } from "lucide-react";
import { useBrands } from "@/components/brands-context";
import { CATEGORIES } from "@/data/brands";
import type { CategoryId } from "@/data/types";
import { cn } from "@/lib/utils";
import { AlertsButton } from "./alerts-panel";
import { catVar } from "./shared";
import { SiteRequestButton } from "./site-request";

export interface FilterState {
  categories: Set<CategoryId>;
  brands: Set<string>;
  includeExpected: boolean;
}

export function Filters({
  value,
  onChange,
  counts,
}: {
  value: FilterState;
  onChange: (v: FilterState) => void;
  counts: Record<string, number>;
}) {
  const toggle = <T,>(set: Set<T>, item: T) => {
    const next = new Set(set);
    if (next.has(item)) next.delete(item);
    else next.add(item);
    return next;
  };

  const { brands } = useBrands();
  const icsQuery = value.brands.size ? `?brands=${[...value.brands].join(",")}` : "";

  return (
    <div className="flex flex-col gap-6">
      <section>
        <h3 className="mb-2 px-2 text-xs font-semibold tracking-wide text-muted">카테고리</h3>
        <ul className="flex flex-col">
          {CATEGORIES.map((c) => {
            const on = value.categories.has(c.id);
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => onChange({ ...value, categories: toggle(value.categories, c.id) })}
                  className="flex w-full items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-surface-2"
                  aria-pressed={on}
                >
                  <span
                    className="grid size-4 place-items-center rounded border-2"
                    style={{ borderColor: catVar(c.id), backgroundColor: on ? catVar(c.id) : "transparent" }}
                  >
                    {on && <Check className="size-3 text-background" strokeWidth={3} />}
                  </span>
                  {c.label}
                </button>
              </li>
            );
          })}
        </ul>
      </section>

      <section>
        <div className="mb-2 flex items-center justify-between px-2">
          <h3 className="text-xs font-semibold tracking-wide text-muted">브랜드</h3>
          {value.brands.size > 0 && (
            <button type="button" className="text-xs text-accent" onClick={() => onChange({ ...value, brands: new Set() })}>
              전체 보기
            </button>
          )}
        </div>
        <div className="flex flex-wrap gap-1.5 px-2">
          {brands.filter((b) => value.categories.has(b.category)).map((b) => {
            const on = value.brands.has(b.id);
            return (
              <button
                key={b.id}
                type="button"
                aria-pressed={on}
                onClick={() => onChange({ ...value, brands: toggle(value.brands, b.id) })}
                className={cn(
                  "rounded-full border px-2.5 py-1 text-xs font-medium transition",
                  on ? "border-transparent bg-foreground text-background" : "bg-surface hover:bg-surface-2",
                )}
              >
                {b.name}
                <span className={cn("ml-1", on ? "opacity-70" : "text-muted")}>{counts[b.id] ?? 0}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section className="px-2">
        <label className="flex cursor-pointer items-center justify-between gap-2 text-sm">
          예상 일정도 보기
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={value.includeExpected}
            onChange={(e) => onChange({ ...value, includeExpected: e.target.checked })}
          />
        </label>
        <p className="mt-1 text-xs text-muted">점선 막대 = 과거 패턴 기반 예상</p>
      </section>

      <a
        href={`/api/calendar.ics${icsQuery}`}
        className="mx-2 flex items-center gap-2 rounded-xl border border-dashed p-3 text-xs text-muted hover:border-accent hover:text-foreground"
      >
        <Rss className="size-4 shrink-0 text-accent" />
        <span>
          <b className="block text-sm text-foreground">구글·애플 캘린더 구독</b>
          {value.brands.size ? "선택한 브랜드만" : "전체 세일"} iCal 피드
        </span>
      </a>

      <AlertsButton />

      <SiteRequestButton />
    </div>
  );
}
