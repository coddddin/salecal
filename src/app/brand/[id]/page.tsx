import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, Bell, ExternalLink } from "lucide-react";
import { StatusPill, TimingLabel } from "@/components/calendar/event-card";
import { SaleReportButton } from "@/components/calendar/sale-report";
import { brandAccents, catVar } from "@/components/calendar/shared";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABEL } from "@/data/brands";
import { HISTORY } from "@/data/history";
import { DEFAULT_PATTERNS } from "@/data/sources";
import type { SaleEvent } from "@/data/types";
import {
  brandDescription,
  brandHistory,
  buyJudgment,
  ddayText,
  describePattern,
  earliestOccurrence,
  modeledSeries,
  nextHistoryEvent,
  nextPatternEvent,
  pastNotInHistory,
  pickNextEvent,
  splitEvents,
  type SeriesHistoryView,
} from "@/lib/brand-page";
import { rangeLabel, todayKST } from "@/lib/dates";
import { displayTitle } from "@/lib/display";
import { evidenceOf } from "@/lib/evidence";
import { listBrandEvents, listBrands } from "@/lib/events-repo";
import { SITE_NAME, SITE_URL } from "@/lib/site";

async function loadBrandPage(id: string) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 }); // 홈과 같이 10분마다 다시 읽기
  cacheTag("events");
  const today = todayKST();
  const brands = await listBrands();
  const brand = brands.find((b) => b.id === id) ?? null;
  if (!brand) return { today, brand, accent: undefined, events: [] as SaleEvent[] };
  const { events } = await listBrandEvents(id);
  return { today, brand, accent: brandAccents(brands)[id], events };
}

export async function generateStaticParams() {
  const brands = await listBrands();
  return brands.map((b) => ({ id: b.id }));
}

/** 과거 기록(최근 5년)에서 배운 규칙 + 그 규칙이 없는 행사만 기본 패턴으로 */
function brandRules(brandId: string, today: string) {
  const all = DEFAULT_PATTERNS.filter((p) => p.brandId === brandId);
  const history = brandHistory(HISTORY, brandId, today, 5, all);
  const modeled = modeledSeries(history);
  const patterns = all.filter((p) => !modeled.has(p.title.replace(/\s+/g, "").toLowerCase()));
  return { history, patterns };
}

function nextInfo(events: SaleEvent[], brandId: string, today: string) {
  const next = pickNextEvent(events, today);
  if (next) return { title: next.title, start: next.start, end: next.end, expected: next.status === "expected" };
  const { patterns, history } = brandRules(brandId, today);
  const occ = earliestOccurrence([nextHistoryEvent(history), nextPatternEvent(patterns, today)]);
  return occ ? { title: occ.title, start: occ.start, end: occ.end, expected: true } : null;
}

/** 구조화 데이터(Event): 공식 확인된(confirmed) 앞으로의 행사만. 예상 일정은 실제 행사가 아니라 넣지 않는다. */
function eventJsonLd(brand: { id: string; name: string; url: string }, upcoming: SaleEvent[]) {
  const pageUrl = `${SITE_URL}/brand/${encodeURIComponent(brand.id)}`;
  const items = upcoming
    .filter((e) => e.status === "confirmed" && !e.sample)
    .slice(0, 10)
    .map((e) => ({
      "@type": "Event",
      name: displayTitle(e.title).includes(brand.name) ? displayTitle(e.title) : `${brand.name} ${displayTitle(e.title)}`,
      startDate: e.start,
      endDate: e.end,
      eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OnlineEventAttendanceMode",
      location: { "@type": "VirtualLocation", url: brand.url },
      organizer: { "@type": "Organization", name: brand.name, url: brand.url },
      url: pageUrl,
      // summary 는 수집기가 기사 문장을 그대로 담은 경우가 많아 구조화 데이터에는 넣지 않는다
      ...(e.discount ? { description: `${brand.name} 할인 ${e.discount}` } : {}),
    }));
  if (items.length === 0) return null;
  // </script> 로 닫히지 않도록 < 를 이스케이프
  return JSON.stringify(items.length === 1 ? { "@context": "https://schema.org", ...items[0] } : { "@context": "https://schema.org", "@graph": items }).replace(/</g, "\\u003c");
}

export async function generateMetadata({ params }: PageProps<"/brand/[id]">): Promise<Metadata> {
  const { id } = await params;
  const { today, brand, events } = await loadBrandPage(id);
  if (!brand) return { title: "브랜드를 찾을 수 없어요" };
  const title = `${brand.name} 세일 일정 · 다음 세일 언제?`;
  const description = brandDescription(brand.name, nextInfo(events, id, today), today);
  const url = `/brand/${encodeURIComponent(id)}`;
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "website", locale: "ko_KR", url, siteName: SITE_NAME, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function BrandPage({ params }: PageProps<"/brand/[id]">) {
  const { id } = await params;
  const { today, brand, accent, events } = await loadBrandPage(id);
  if (!brand) notFound();

  const color = catVar(brand.category);
  const accentColor = accent ?? color;
  const next = pickNextEvent(events, today);
  const { patterns, history } = brandRules(id, today);
  const predicted = next ? null : earliestOccurrence([nextHistoryEvent(history), nextPatternEvent(patterns, today)]);
  const { upcoming, past: pastPool } = splitEvents(events, today, 50);
  const past = pastPool.slice(0, 10);
  // "최근 5년" 타임라인과 겹치는 지난 일정은 빼서 같은 날짜가 두 번 보이지 않게 한다.
  // 최근 10개가 전부 겹쳐도 그 아래 일정이 보이도록 후보를 넓게 잡고 중복 제거 뒤에 자른다
  const pastVisible = pastNotInHistory(pastPool, history).slice(0, 10);
  const jsonLd = eventJsonLd(brand, upcoming);
  const historyCount = history.reduce((sum, h) => sum + h.n, 0);
  const judgment = buyJudgment({
    today,
    next: next
      ? { title: next.title, start: next.start, end: next.end, expected: next.status === "expected", discount: next.discount }
      : predicted
        ? { title: predicted.title, start: predicted.start, end: predicted.end, expected: true }
        : null,
    pastDiscounts: past.map((e) => e.discount),
    historyCount,
  });

  return (
    <main className="mx-auto w-full max-w-3xl px-4 py-5 sm:px-6">
      {jsonLd && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: jsonLd }} />}
      <nav aria-label="이동 경로" className="mb-4 flex items-center gap-1.5 text-sm text-muted">
        <Link href="/" className="-my-2.5 inline-flex items-center gap-1 py-2.5 hover:text-foreground">
          <ArrowLeft className="size-4" /> 세일 달력
        </Link>
        <span aria-hidden>/</span>
        <span className="text-foreground">{brand.name}</span>
      </nav>

      <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <h1 className="text-2xl font-bold" style={{ color: accentColor }}>
          {brand.name}
        </h1>
        <span className="rounded-full border px-2 py-0.5 text-xs text-muted">{CATEGORY_LABEL[brand.category]}</span>
        <a
          href={brand.url}
          target="_blank"
          rel="noopener noreferrer"
          className="ml-auto -my-2.5 inline-flex items-center gap-1 py-2.5 text-sm text-muted underline-offset-2 hover:text-foreground hover:underline"
        >
          공식 사이트 <ExternalLink className="size-3.5" />
        </a>
      </header>

      <section
        aria-labelledby="next-sale"
        className="mt-5 rounded-2xl border bg-surface p-4 sm:p-5"
        style={{ borderColor: `color-mix(in oklab, ${accentColor} 40%, var(--border))` }}
      >
        <h2 id="next-sale" className="text-sm font-semibold text-muted">
          다음 세일
        </h2>
        {next ? (
          <Hero event={next} today={today} />
        ) : predicted ? (
          <div className="mt-2">
            <p className="text-xl font-bold leading-tight sm:text-2xl">{displayTitle(predicted.title)}</p>
            <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
              <span className="font-medium">{rangeLabel(predicted.start, predicted.end, today)}</span>
              <span className="text-xs font-semibold">{ddayText(predicted.start, predicted.end, today)}</span>
              <span className="rounded-full border border-dashed px-2 py-0.5 text-[11px] font-semibold text-muted">예상 (정기 패턴)</span>
            </p>
            <p className="mt-2 text-xs leading-relaxed text-muted">
              🔁 지난 일정의 반복 주기로 계산한 날짜예요. 공식 발표가 나오면 확정으로 바뀌어요.{" "}
              <a href={predicted.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                근거 보기
              </a>
            </p>
          </div>
        ) : (
          <p className="mt-2 text-base text-muted">아직 알려진 일정이 없어요.</p>
        )}
        <Button variant="outline" className="mt-4 w-full sm:w-auto" asChild>
          <Link href={`/?brand=${encodeURIComponent(id)}`}>
            <Bell /> 이 브랜드 알림 받기
          </Link>
        </Button>
      </section>

      {judgment && (
        <section aria-labelledby="buy-now" className="mt-4 rounded-2xl border bg-surface p-4 sm:p-5">
          <h2 id="buy-now" className="text-sm font-semibold text-muted">
            지금 사도 될까?
          </h2>
          <p className="mt-1.5 text-lg font-bold leading-tight">{judgment.verdict}</p>
          <p className="mt-1 text-sm leading-relaxed text-muted">{judgment.reason}</p>
        </section>
      )}

      <section aria-labelledby="upcoming" className="mt-8">
        <h2 id="upcoming" className="mb-3 text-lg font-bold">
          다가오는 일정
        </h2>
        {upcoming.length === 0 && !predicted ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted">예정된 일정이 아직 없어요.</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {predicted && (
              <li className="flex items-center gap-3 rounded-xl border border-dashed bg-surface p-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-lg text-sm font-bold" style={{ backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, color: accentColor }}>
                  {brand.name.slice(0, 1)}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{displayTitle(predicted.title)}</span>
                  <span className="mt-0.5 block text-xs text-muted">{rangeLabel(predicted.start, predicted.end, today)} · 정기 패턴 예상</span>
                </span>
                <span className="shrink-0 rounded-full border border-dashed px-2 py-0.5 text-[11px] font-semibold text-muted">예상</span>
              </li>
            )}
            {upcoming.map((e) => (
              <li key={e.id}>
                <EventRow event={e} today={today} color={color} accent={accentColor} initial={brand.name.slice(0, 1)} />
              </li>
            ))}
          </ul>
        )}
        <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border border-dashed p-3">
          <p className="min-w-0 flex-1 text-sm text-muted">여기 없는 {brand.name} 세일을 알고 있나요?</p>
          <SaleReportButton brand={{ id: brand.id, name: brand.name }} />
        </div>
      </section>

      <section aria-labelledby="history" className="mt-8">
        <h2 id="history" className="mb-1 text-lg font-bold">
          최근 5년
        </h2>
        {history.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted">
            아직 기록이 쌓이는 중이에요. 세일이 열릴 때마다 여기에 날짜가 남고, 기록이 모이면 다음 세일 시기를 예상할 수 있어요.
          </p>
        ) : (
          <>
            <p className="mb-3 text-xs text-muted">
              해마다 실제로 열린 날짜와, 그 기록으로 계산한 다음 예상일이에요. {brand.name} 기록은 모두 {historyCount}건이에요.
            </p>
            <ul className="flex flex-col gap-2">
              {history.map((h) => (
                <li key={h.series}>
                  <HistoryCard view={h} today={today} />
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {patterns.length > 0 && (
      <section aria-labelledby="patterns" className="mt-8">
        <h2 id="patterns" className="mb-3 text-lg font-bold">
          정기 세일 패턴
        </h2>
        {(
          <ul className="flex flex-col gap-2">
            {patterns.map((p) => (
              <li key={p.title} className="rounded-xl border bg-surface p-3">
                <p className="font-semibold">{displayTitle(p.title)}</p>
                <p className="mt-0.5 text-sm text-muted">{describePattern(p)}</p>
                <a
                  href={p.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1 inline-block text-xs text-muted underline underline-offset-2 hover:text-foreground"
                >
                  근거 보기
                </a>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      {/* 타임라인에 없는 지난 일정이 있을 때만. 전부 겹치면 섹션째 숨긴다 (기록이 없다는 말과 모순 방지) */}
      {(pastVisible.length > 0 || history.length === 0) && (
      <section aria-labelledby="past" className="mt-8">
        <h2 id="past" className="mb-3 text-lg font-bold">
          지난 일정
        </h2>
        {pastVisible.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-sm text-muted">지난 일정 기록이 아직 없어요.</p>
        ) : (
          <ul className="divide-y rounded-xl border bg-surface">
            {pastVisible.map((e) => (
              <li key={e.id} className="flex flex-col px-3 py-1">
                <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className="truncate py-2 font-medium hover:underline">
                  {displayTitle(e.title)}
                </a>
                <span className="pb-1 text-xs text-muted">
                  {rangeLabel(e.start, e.end, today)}
                  {e.discount ? ` · ${e.discount}` : ""}
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>
      )}

      <p className="mt-8 text-center text-xs text-muted">
        <Link href="/" className="inline-block py-3 underline underline-offset-2 hover:text-foreground">
          전체 세일 달력으로 돌아가기
        </Link>
      </p>
    </main>
  );
}

function Hero({ event, today }: { event: SaleEvent; today: string }) {
  const evidence = evidenceOf(event);
  return (
    <div className="mt-2">
      <p className="text-xl font-bold leading-tight sm:text-2xl">{displayTitle(event.title)}</p>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
        <span className="font-medium">{rangeLabel(event.start, event.end, today)}</span>
        <span className="text-xs font-semibold">{ddayText(event.start, event.end, today)}</span>
        <StatusPill event={event} />
      </p>
      {event.discount && <p className="mt-2 text-sm font-semibold">{event.discount}</p>}
      <p className="mt-2 text-xs text-muted">
        {evidence.line} ·{" "}
        <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
          출처 보기
        </a>
      </p>
    </div>
  );
}

function EventRow({ event, today, color, accent, initial }: { event: SaleEvent; today: string; color: string; accent: string; initial: string }) {
  return (
    <a
      href={event.sourceUrl}
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center gap-3 rounded-xl border bg-surface p-3 transition hover:border-[color:var(--c)]"
      style={{ "--c": color } as React.CSSProperties}
    >
      <span
        className="grid size-10 shrink-0 place-items-center rounded-lg text-sm font-bold"
        style={{ backgroundColor: `color-mix(in oklab, ${color} 18%, transparent)`, color: accent }}
      >
        {initial}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-semibold">{displayTitle(event.title)}</span>
        <span className="mt-0.5 block text-xs text-muted">
          {rangeLabel(event.start, event.end, today)} · {evidenceOf(event).short}
        </span>
        {event.discount && <span className="mt-0.5 block truncate text-xs font-medium">{event.discount}</span>}
      </span>
      <span className="flex shrink-0 flex-col items-end gap-1.5">
        <TimingLabel event={event} today={today} />
        <StatusPill event={event} />
      </span>
    </a>
  );
}

const LEVEL_STYLE: Record<string, string> = {
  높음: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400",
  보통: "border-amber-500/40 text-amber-700 dark:text-amber-400",
  낮음: "border-rose-500/40 text-rose-700 dark:text-rose-400",
};

function HistoryCard({ view, today }: { view: SeriesHistoryView; today: string }) {
  return (
    <div className="rounded-xl border bg-surface p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-semibold">{displayTitle(view.series)}</p>
        {view.level && (
          <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${LEVEL_STYLE[view.level]}`} title={`신뢰도 ${view.confidence}`}>
            신뢰도 {view.level}
          </span>
        )}
      </div>
      {/* 연도별 날짜 격자는 아래 타임라인과 같은 날짜를 두 번 보여줘서 뺐다. 날짜는 타임라인 한 곳에서만 */}
      <p className="mt-2 text-sm text-muted">{view.rule ?? "기록이 1번뿐이라 아직 규칙을 정하지 못했어요."}</p>
      {view.slotRules.length > 0 && (
        <ul className="mt-1 list-disc pl-4 text-xs text-muted">
          {view.slotRules.map((r) => (
            <li key={r}>{r}</li>
          ))}
        </ul>
      )}
      <ol className="mt-3 flex flex-col gap-1 border-l pl-3 text-xs text-muted">
        {view.timeline.map((t) => (
          <li key={t.start} className="flex flex-wrap items-center gap-x-2">
            <span className="font-medium text-foreground">{rangeLabel(t.start, t.end, today)}</span>
            <span>{t.confidence === "official" ? "공식 발표" : t.confidence === "press" ? "언론 보도" : "정리 글"}</span>
            <a href={t.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
              근거
            </a>
          </li>
        ))}
      </ol>
      <p className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        {view.next ? (
          <span>
            다음 예상 <b className="font-semibold">{rangeLabel(view.next.start, view.next.end, today)}</b>
          </span>
        ) : (
          <span className="text-muted">다음 예상일 없음</span>
        )}
        <a href={view.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-muted underline underline-offset-2 hover:text-foreground">
          최근 근거
        </a>
      </p>
    </div>
  );
}
