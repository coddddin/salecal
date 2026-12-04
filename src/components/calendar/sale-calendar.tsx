"use client";

import { Bell, CalendarDays, ChevronLeft, ChevronRight, List, Moon, SlidersHorizontal, Sun } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { UserMenu } from "@/components/user-menu";
import { useBrands } from "@/components/brands-context";
import { useSubscription } from "@/components/subscription-context";
import { CATEGORIES } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { daysLeft, daysUntil, phaseOf } from "@/lib/calendar";
import { monthKey, shiftMonth } from "@/lib/dates";
import { cn } from "@/lib/utils";
import { EventSheet, type SheetState } from "./event-sheet";
import { Filters, type FilterState } from "./filters";
import { ListView } from "./list-view";
import { MonthView } from "./month-view";
import { SidebarScroll } from "./sidebar-scroll";

type View = "month" | "list";

export function SaleCalendar({ events, today, isSample }: { events: SaleEvent[]; today: string; isSample: boolean }) {
  const { byId } = useBrands();
  const sub = useSubscription();
  const [mineOnly, setMineOnly] = useState(false);
  // 로그인 + 구독 브랜드가 있을 때만 "내 브랜드만 보기" 적용
  const myBrands = useMemo(() => (sub.user && sub.brands.length ? new Set(sub.brands) : null), [sub.user, sub.brands]);
  const onlyMine = mineOnly && myBrands !== null;
  const [month, setMonth] = useState(monthKey(today));
  const [view, setView] = useState<View>("month");
  const [sheet, setSheet] = useState<SheetState>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    categories: new Set(CATEGORIES.map((c) => c.id)),
    brands: new Set(),
    includeExpected: true,
  });

  const toggleTheme = () => {
    const next = !document.documentElement.classList.contains("dark");
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("theme", next ? "dark" : "light");
    } catch {}
  };

  const visible = useMemo(
    () =>
      events.filter((e) => {
        const b = byId[e.brandId];
        if (!b || !filters.categories.has(b.category)) return false;
        if (filters.brands.size && !filters.brands.has(e.brandId)) return false;
        if (onlyMine && !myBrands.has(e.brandId)) return false;
        if (!filters.includeExpected && e.status === "expected") return false;
        return true;
      }),
    [events, filters, byId, onlyMine, myBrands],
  );

  const counts = useMemo(() => {
    const c: Record<string, number> = {};
    for (const e of events) if (phaseOf(e, today) !== "ended") c[e.brandId] = (c[e.brandId] ?? 0) + 1;
    return c;
  }, [events, today]);

  const stats = {
    live: visible.filter((e) => phaseOf(e, today) === "live").length,
    endingSoon: visible.filter((e) => phaseOf(e, today) === "live" && daysLeft(e, today) <= 2).length,
    thisWeek: visible.filter((e) => phaseOf(e, today) === "upcoming" && daysUntil(e, today) <= 7).length,
  };

  const [y, m] = month.split("-").map(Number);
  const filterPanel = <Filters value={filters} onChange={setFilters} counts={counts} />;

  return (
    <div className="mx-auto flex min-h-screen max-w-[1400px]">
      {/* 사이드바 (데스크톱) */}
      <aside className="sticky top-0 hidden h-screen w-64 shrink-0 flex-col border-r lg:flex">
        {/* 로고·필터만 스크롤 (스크롤바 없음), 로그인 영역은 바닥에 고정 */}
        <SidebarScroll className="flex flex-col gap-6 px-3 py-5">
          <Logo />
          {filterPanel}
        </SidebarScroll>
        <div className="border-t px-5 py-4">
          <UserMenu />
        </div>
      </aside>

      <main className="min-w-0 flex-1 px-4 py-5 sm:px-6">
        {/* 헤더 */}
        <header className="mb-5 flex flex-wrap items-center gap-2">
          <div className="lg:hidden">
            <Logo />
          </div>
          <div className="ml-auto flex items-center gap-1 lg:hidden">
            <UserMenu compact />
            <Button variant="outline" size="icon" onClick={() => setFiltersOpen(true)} aria-label="필터">
              <SlidersHorizontal />
            </Button>
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="테마 전환">
              <Sun className="hidden dark:block" />
              <Moon className="dark:hidden" />
            </Button>
          </div>

          <div className="flex w-full items-center gap-2 lg:w-auto">
            {view === "month" && (
              <>
                <Button variant="outline" size="sm" onClick={() => setMonth(monthKey(today))}>
                  오늘
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, -1))} aria-label="이전 달">
                  <ChevronLeft />
                </Button>
                <Button variant="ghost" size="icon" onClick={() => setMonth(shiftMonth(month, 1))} aria-label="다음 달">
                  <ChevronRight />
                </Button>
                <h1 className="text-xl font-bold tabular-nums sm:text-2xl">
                  {y}년 {m}월
                </h1>
              </>
            )}
            {view === "list" && <h1 className="text-xl font-bold sm:text-2xl">세일 모아보기</h1>}
          </div>

          <div className="ml-auto flex items-center gap-2 max-lg:w-full">
            <div className="flex rounded-lg border bg-surface p-0.5 max-lg:flex-1" role="tablist">
              {(
                [
                  ["month", "달력", CalendarDays],
                  ["list", "목록", List],
                ] as const
              ).map(([v, text, Icon]) => (
                <button
                  key={v}
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium",
                    view === v ? "bg-foreground text-background" : "text-muted hover:text-foreground",
                  )}
                >
                  <Icon className="size-4" /> {text}
                </button>
              ))}
            </div>
            <Button variant="ghost" size="icon" onClick={toggleTheme} aria-label="테마 전환" className="max-lg:hidden">
              <Sun className="hidden dark:block" />
              <Moon className="dark:hidden" />
            </Button>
          </div>
        </header>

        {isSample && (
          <p className="mb-4 rounded-xl border border-dashed px-3 py-2 text-xs text-muted">
            지금 보이는 일정은 화면 개발용 <b className="text-foreground">예시 데이터</b>예요. Firebase 연결 후 실제 데이터로 바뀝니다.
          </p>
        )}

        {myBrands && (
          <div className="mb-3 flex">
            <button
              type="button"
              aria-pressed={onlyMine}
              onClick={() => setMineOnly(!onlyMine)}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-medium transition",
                onlyMine ? "border-transparent bg-foreground text-background" : "bg-surface text-muted hover:text-foreground",
              )}
            >
              <Bell className="size-3.5" /> 내 브랜드만 보기
              <span className={cn(onlyMine ? "opacity-70" : "text-muted")}>{myBrands.size}</span>
            </button>
          </div>
        )}

        {/* 요약 */}
        <div className="mb-5 grid grid-cols-3 gap-2">
          <Stat label="진행 중" value={stats.live} accent />
          <Stat label="2일 내 종료" value={stats.endingSoon} />
          <Stat label="7일 내 시작" value={stats.thisWeek} />
        </div>

        {view === "month" ? (
          <>
          <MonthView
            month={month}
            today={today}
            events={visible}
            onSelect={(event) => setSheet({ kind: "event", event })}
            onSelectDay={(day) => setSheet({ kind: "day", day, events: visible.filter((e) => e.start <= day && e.end >= day) })}
          />
          <Legend />
          </>
        ) : (
          <ListView today={today} events={visible} onSelect={(event) => setSheet({ kind: "event", event })} />
        )}
      </main>

      <EventSheet state={sheet} today={today} onClose={() => setSheet(null)} onSelect={(event) => setSheet({ kind: "event", event })} />

      <Sheet open={filtersOpen} onOpenChange={setFiltersOpen}>
        <SheetContent side="left" className="max-w-xs">
          <SheetTitle className="text-lg font-bold">필터</SheetTitle>
          {filterPanel}
        </SheetContent>
      </Sheet>
    </div>
  );
}

function Legend() {
  return (
    <div className="mt-3 flex flex-col gap-1 px-1 text-xs text-muted">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-7 rounded-sm border-l-[3px] border-l-accent bg-accent/15" aria-hidden /> 확정
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-7 rounded-sm bg-accent/15 outline-1 -outline-offset-1 outline-dashed outline-accent/70" aria-hidden /> 예상
        </span>
      </div>
      <p>예상 일정은 과거 패턴 기반이며 발표되면 확정으로 바뀌어요</p>
    </div>
  );
}

function Logo() {
  return (
    <div className="flex items-center gap-2 px-2">
      <span className="grid size-8 place-items-center rounded-lg bg-accent text-sm font-black text-accent-fg">%</span>
      <span className="text-lg font-extrabold tracking-tight">세일캘린더</span>
    </div>
  );
}

function Stat({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div className="rounded-xl border bg-surface px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("text-2xl font-bold tabular-nums", accent && "text-live")}>{value}</div>
    </div>
  );
}
