import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, CalendarDays, CalendarPlus, ExternalLink } from "lucide-react";
import { DiscountPill, StatusPill } from "@/components/calendar/event-card";
import { ShareButtons } from "@/components/share-buttons";
import { Button } from "@/components/ui/button";
import { CATEGORY_LABEL } from "@/data/brands";
import { rangeLabel } from "@/lib/dates";
import { displayTitle } from "@/lib/display";
import { evidenceOf } from "@/lib/evidence";
import { eventPath, shareContent, timingText } from "@/lib/share";
import { SITE_NAME } from "@/lib/site";
import { loadShared, shareableIds } from "./data";

export async function generateStaticParams() {
  const ids = await shareableIds();
  // 일정이 하나도 없을 때도 빌드가 되도록 자리 하나 (없는 id는 404)
  return (ids.length ? ids : ["_"]).map((id) => ({ id }));
}

export async function generateMetadata({ params }: PageProps<"/e/[id]">): Promise<Metadata> {
  const { id } = await params;
  const { today, event, brand } = await loadShared(id);
  if (!event) return { title: "일정을 찾을 수 없어요", robots: { index: false } };
  const { title, text } = shareContent(event, brand?.name, today);
  const description = `${text}. ${SITE_NAME}에서 세일 일정을 확인하고 알림을 받아 보세요.`;
  const url = eventPath(event.id);
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { type: "article", locale: "ko_KR", url, siteName: SITE_NAME, title, description },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function SharedEventPage({ params }: PageProps<"/e/[id]">) {
  const { id } = await params;
  const { today, event, brand } = await loadShared(id);
  if (!event) notFound();
  const evidence = evidenceOf(event);
  const timing = timingText(event, today);
  const ended = event.end < today;

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-6 sm:px-6">
      <nav className="mb-5 text-sm text-muted">
        <Link href="/" className="inline-flex items-center gap-1 hover:text-foreground">
          <ArrowLeft className="size-4" /> {SITE_NAME}
        </Link>
      </nav>

      <article className="rounded-2xl border bg-surface p-5">
        <p className="flex items-center gap-2 text-sm">
          {brand ? (
            <Link href={`/brand/${encodeURIComponent(brand.id)}`} className="font-semibold hover:underline">
              {brand.name}
            </Link>
          ) : null}
          {brand && <span className="text-muted">· {CATEGORY_LABEL[brand.category]}</span>}
        </p>
        <h1 className="mt-1 text-2xl leading-tight font-bold">{displayTitle(event.title)}</h1>
        <p className="mt-3 flex flex-wrap items-center gap-2 text-sm">
          <span className="font-medium">{rangeLabel(event.start, event.end, today)}</span>
          <span className={timing === "종료" ? "text-muted" : "font-semibold text-live"}>{timing}</span>
          <StatusPill event={event} />
        </p>
        {event.discount && <DiscountPill discount={event.discount} className="mt-3 inline-block px-3 py-1 text-base" />}
        {event.summary && <p className="mt-3 text-sm leading-relaxed text-muted">{event.summary}</p>}
        <p className="mt-4 rounded-xl bg-surface-2 p-3 text-xs leading-relaxed text-muted">
          {evidence.line} ·{" "}
          <a href={event.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
            출처 보기
          </a>
          {event.status === "expected" && <><br />공식 발표가 나오면 확정으로 바뀌어요.</>}
        </p>

        <div className="mt-5 flex flex-col gap-2">
          {!ended && (
            <Button asChild>
              <Link href={`/?event=${encodeURIComponent(event.id)}`}>
                <CalendarDays /> 세일 달력에서 보기 · 알림 받기
              </Link>
            </Button>
          )}
          <div className={ended ? "grid grid-cols-1 gap-2" : "grid grid-cols-2 gap-2"}>
            <Button variant="outline" asChild>
              <a href={brand?.url ?? event.sourceUrl} target="_blank" rel="noopener noreferrer">
                <ExternalLink /> {brand ? `${brand.name} 가기` : "행사 페이지"}
              </a>
            </Button>
            {!ended && (
              <Button variant="outline" asChild>
                <a href={`/api/calendar.ics?event=${encodeURIComponent(event.id)}`}>
                  <CalendarPlus /> 내 캘린더에 추가
                </a>
              </Button>
            )}
          </div>
          <ShareButtons event={event} brandName={brand?.name} today={today} className="mt-2" />
        </div>
      </article>
    </main>
  );
}
