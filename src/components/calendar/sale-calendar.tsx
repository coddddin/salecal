"use client";

import { Bell, CalendarDays, ChevronLeft, ChevronRight, List, Moon, SlidersHorizontal, Sun } from "lucide-react";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { UserMenu } from "@/components/user-menu";
import { useBrands } from "@/components/brands-context";
import { useSubscription } from "@/components/subscription-context";
import { CATEGORIES } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { daysLeft, daysUntil, phaseOf } from "@/lib/calendar";
import { monthKey, shiftMonth } from "@/lib/dates";
import { displayTitle } from "@/lib/display";
import { cn } from "@/lib/utils";
import { EventSheet, type SheetState } from "./event-sheet";
import { Filters, type FilterState } from "./filters";
import { ListView } from "./list-view";
import { MonthView } from "./month-view";
import { SidebarScroll } from "./sidebar-scroll";
import { useToday } from "@/components/use-today";

type View = "month" | "list";

const NARROW = "(max-width: 1023px)";
const subscribeNarrow = (cb: () => void) => {
  const mq = window.matchMedia(NARROW);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};
const subscribeNone = () => () => {};
const readBrandParam = () => new URLSearchParams(window.location.search).get("brand");
const readEventParam = () => new URLSearchParams(window.location.search).get("event");
const isNarrow = () => window.matchMedia(NARROW).matches;

export function SaleCalendar({ events, today: serverToday, isSample }: { events: SaleEvent[]; today: string; isSample: boolean }) {
  // 캐시된 서버 날짜가 굳어 있어도 D-day는 실제 오늘(KST) 기준으로 센다
  const today = useToday(serverToday);
  const { byId } = useBrands();
  const sub = useSubscription();
  const [mineOnly, setMineOnly] = useState(false);
  // 로그인 + 구독 브랜드가 있을 때만 "내 브랜드만 보기" 적용
  const myBrands = useMemo(() => (sub.user && sub.brands.length ? new Set(sub.brands) : null), [sub.user, sub.brands]);
  const onlyMine = mineOnly && myBrands !== null;
  const [month, setMonth] = useState(monthKey(today));
  // 좁은 화면은 목록이 기본, 탭을 누르면 그 선택이 우선.
  // 서버·하이드레이션 중에는 화면 폭을 알 수 없어(null) 달력·목록을 둘 다 그리고 CSS(sm 미디어쿼리)로 하나만 보여 준다.
  // 그래서 첫 화면이 "달력 → 목록"으로 바뀌는 깜빡임이 없고, 폭을 알게 되면 보이는 쪽만 남긴다.
  const narrow = useSyncExternalStore<boolean | null>(subscribeNarrow, isNarrow, () => null);
  const [chosenView, setView] = useState<View | null>(null);
  const view: View | null = chosenView ?? (narrow === null ? null : narrow ? "list" : "month");
  const auto = view === null;
  const showMonth = view === null || view === "month";
  const showList = view === null || view === "list";
  // ?event=<id> (푸시 알림을 눌러 들어온 경우)면 그 일정 상세를 먼저 연다. 닫거나 다른 걸 고르면 그쪽이 우선
  const urlEvent = useSyncExternalStore(subscribeNone, readEventParam, () => null);
  const [picked, setSheet] = useState<SheetState | undefined>(undefined);
  const linked = useMemo(() => (urlEvent ? events.find((e) => e.id === urlEvent) : undefined), [urlEvent, events]);
  const sheet: SheetState = picked !== undefined ? picked : linked ? { kind: "event", event: linked } : null;
  const [filtersOpen, setFiltersOpen] = useState(false);
  // ?brand=<id> 로 들어오면 그 브랜드만 먼저 선택 ("/"를 정적으로 두려고 브라우저 주소에서 읽는다)
  const urlBrand = useSyncExternalStore(subscribeNone, readBrandParam, () => null);
  const [edited, setFilters] = useState<FilterState | null>(null);
  const filters = useMemo<FilterState>(
    () =>
      edited ?? {
        categories: new Set(CATEGORIES.map((c) => c.id)),
        brands: new Set(urlBrand && byId[urlBrand] ? [urlBrand] : []),
        includeExpected: true,
      },
    [edited, urlBrand, byId],
  );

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

  const stats = useMemo(() => {
    const live = visible.filter((e) => phaseOf(e, today) === "live");
    const upcoming = visible.filter((e) => phaseOf(e, today) === "upcoming");
    const endingSoon = live.reduce<SaleEvent | null>((best, e) => (!best || e.end < best.end ? e : best), null);
    const nextStart = upcoming.reduce<SaleEvent | null>((best, e) => (!best || e.start < best.start ? e : best), null);
    return { live: live.length, endingSoon, nextStart };
  }, [visible, today]);

  const describe = (e: SaleEvent | null) => {
    if (!e) return "";
    const brand = byId[e.brandId];
    const title = displayTitle(e.title);
    return brand && !title.includes(brand.name) ? `${brand.name} ${title}` : title;
  };
  const endingLeft = stats.endingSoon ? daysLeft(stats.endingSoon, today) : 0;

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

          {showMonth && (
            <div className={cn("flex w-full items-center gap-2 lg:w-auto", auto && "max-lg:hidden")}>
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
            </div>
          )}
          {showList && (
            <div className={cn("flex w-full items-center gap-2 lg:w-auto", auto && "lg:hidden")}>
              <h1 className="text-xl font-bold sm:text-2xl">세일 모아보기</h1>
            </div>
          )}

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
                  aria-selected={auto ? v === "month" : view === v}
                  onClick={() => setView(v)}
                  className={cn(
                    "flex flex-1 items-center justify-center gap-1.5 rounded-md px-3 py-2 text-sm font-medium max-lg:py-2.5",
                    auto
                      ? v === "month"
                        ? "text-muted hover:text-foreground lg:bg-foreground lg:text-background"
                        : "bg-foreground text-background lg:bg-transparent lg:text-muted lg:hover:text-foreground"
                      : view === v
                        ? "bg-foreground text-background"
                        : "text-muted hover:text-foreground",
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
          <Stat label="진행 중" value={stats.live} sub="" accent />
          <Stat
            label="곧 종료"
            value={stats.endingSoon ? (endingLeft === 0 ? "오늘" : `D-${endingLeft}`) : "—"}
            sub={describe(stats.endingSoon)}
            danger={!!stats.endingSoon && endingLeft <= 2}
          />
          <Stat label="다음 시작" value={stats.nextStart ? `D-${daysUntil(stats.nextStart, today)}` : "—"} sub={describe(stats.nextStart)} />
        </div>

        {showMonth && (
          <div className={cn(auto && "max-lg:hidden")}>
            <MonthView
              month={month}
              today={today}
              events={visible}
              onSelect={(event) => setSheet({ kind: "event", event })}
              onSelectDay={(day) => setSheet({ kind: "day", day, events: visible.filter((e) => e.start <= day && e.end >= day) })}
            />
            <Legend />
          </div>
        )}
        {showList && (
          <div className={cn(auto && "lg:hidden")}>
            <ListView today={today} events={visible} onSelect={(event) => setSheet({ kind: "event", event })} />
          </div>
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

function Stat({ label, value, sub, accent, danger }: { label: string; value: number | string; sub?: string; accent?: boolean; danger?: boolean }) {
  return (
    <div className="min-w-0 rounded-xl border bg-surface px-3 py-2.5">
      <div className="text-xs text-muted">{label}</div>
      <div className={cn("text-2xl font-bold tabular-nums", accent && "text-live", danger && "text-danger")}>{value}</div>
      {sub !== undefined && <div className="mt-0.5 h-4 truncate text-[11px] leading-4 text-muted">{sub}</div>}
    </div>
  );
}
