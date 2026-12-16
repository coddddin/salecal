"use client";

import { Check, ListFilter, Rss } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { useBrands } from "@/components/brands-context";
import { CATEGORIES } from "@/data/brands";
import type { CategoryId } from "@/data/types";
import { cn } from "@/lib/utils";
import { AlertsButton } from "./alerts-panel";
import { catVar } from "./shared";
import { SaleReportButton } from "./sale-report";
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
  const [showAllBrands, setShowAllBrands] = useState(false);
  // 일정이 있는 브랜드(또는 선택한 브랜드)만 먼저 보여 주고, 나머지는 '더보기'로
  const inCategory = brands.filter((b) => value.categories.has(b.category));
  const active = inCategory
    .filter((b) => (counts[b.id] ?? 0) > 0 || value.brands.has(b.id))
    .sort((a, b) => (counts[b.id] ?? 0) - (counts[a.id] ?? 0));
  const quiet = inCategory.filter((b) => !active.includes(b));
  const visibleBrands = showAllBrands ? [...active, ...quiet] : active;
  const hiddenCount = showAllBrands ? 0 : quiet.length;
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
          {visibleBrands.map((b) => {
            const on = value.brands.has(b.id);
            return (
              <span
                key={b.id}
                className={cn(
                  "inline-flex items-stretch overflow-hidden rounded-full border text-xs font-medium transition",
                  on ? "border-transparent bg-foreground text-background" : "bg-surface hover:bg-surface-2",
                )}
              >
                {/* 브랜드 이름을 누르면 브랜드 페이지로, 오른쪽 아이콘은 달력 필터 */}
                <Link
                  href={`/brand/${encodeURIComponent(b.id)}`}
                  prefetch={false}
                  className="py-1 pr-1.5 pl-2.5 hover:underline"
                  title={`${b.name} 세일 일정 보기`}
                >
                  {b.name}
                  <span className={cn("ml-1", on ? "opacity-70" : "text-muted")}>{counts[b.id] ?? 0}</span>
                </Link>
                <button
                  type="button"
                  aria-pressed={on}
                  aria-label={`${b.name} 일정만 달력에서 보기`}
                  title="달력에서 이 브랜드만 보기"
                  onClick={() => onChange({ ...value, brands: toggle(value.brands, b.id) })}
                  className={cn("grid place-items-center border-l px-1.5", on ? "border-background/30" : "border-border text-muted hover:text-foreground")}
                >
                  {on ? <Check className="size-3.5" /> : <ListFilter className="size-3.5" />}
                </button>
              </span>
            );
          })}
          {hiddenCount > 0 && (
            <button type="button" onClick={() => setShowAllBrands(true)} className="rounded-full px-2.5 py-1 text-xs text-muted hover:text-foreground">
              +{hiddenCount}개 더보기
            </button>
          )}
          {showAllBrands && quiet.length > 0 && (
            <button type="button" onClick={() => setShowAllBrands(false)} className="rounded-full px-2.5 py-1 text-xs text-muted hover:text-foreground">
              접기
            </button>
          )}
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
      </section>

      <div className="grid grid-cols-2 gap-1.5 px-2">
        <a
          href={`/api/calendar.ics${icsQuery}`}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border bg-surface px-1 py-2.5 text-center text-[11px] leading-tight text-muted transition hover:border-accent hover:text-foreground"
          title={`구글·애플 캘린더 구독 (${value.brands.size ? "선택한 브랜드만" : "전체 세일"})`}
        >
          <Rss className="size-4 text-accent" />
          <span className="font-medium text-foreground">캘린더 구독</span>
        </a>
        <AlertsButton />
        <SiteRequestButton />
        <SaleReportButton compact />
      </div>
    </div>
  );
}
