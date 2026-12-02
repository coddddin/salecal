import { cacheLife, cacheTag } from "next/cache";
import { addDays, todayKST } from "@/lib/dates";
import { getFeedSettings, listBrands, listEvents } from "@/lib/events-repo";
import { isFeedToken } from "@/lib/feed-token";
import { buildCalendar, type AlarmDays } from "@/lib/ics";

/**
 * 캘린더 앱은 구독 주소를 자주 확인하므로, Firestore 읽기를 요청마다 하지 않고
 * 1시간 동안 저장해 둔다 (관리자가 일정을 바꾸면 "events" 태그로 즉시 갱신).
 */
async function loadFeedData() {
  "use cache";
  cacheLife({ stale: 1800, revalidate: 3600, expire: 86400 });
  cacheTag("events");
  const [{ events }, brandList] = await Promise.all([listEvents(addDays(todayKST(), -31)), listBrands()]);
  return { events, names: Object.fromEntries(brandList.map((b) => [b.id, b.name])) as Record<string, string> };
}

/**
 * 개인 피드 설정은 토큰별로 5분만 저장 (브랜드를 바꾸면 늦어도 몇 분 안에 반영).
 * 오류는 저장하지 않고 그대로 던진다.
 */
async function loadPersonalFeed(token: string) {
  "use cache";
  cacheLife({ stale: 60, revalidate: 300, expire: 600 });
  return getFeedSettings(token);
}

const text = (body: string, status: number) => new Response(body, { status, headers: { "Content-Type": "text/plain; charset=utf-8" } });

/** /api/calendar.ics?brands=steam,musinsa  또는  ?event=<id>  또는  ?feed=<개인 토큰> */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const feedToken = url.searchParams.get("feed");
  const eventId = url.searchParams.get("event");
  let brands = url.searchParams.get("brands")?.split(",").filter(Boolean);
  let alarmDays: AlarmDays | undefined;

  if (feedToken !== null) {
    if (!isFeedToken(feedToken)) return text("구독 주소를 찾을 수 없어요.", 404);
    let feed;
    try {
      feed = await loadPersonalFeed(feedToken);
    } catch (err) {
      console.error("[calendar.ics] 개인 피드 읽기 실패:", err);
      return text("잠시 후 다시 시도해 주세요.", 503);
    }
    if (!feed) return text("구독 주소를 찾을 수 없어요.", 404);
    brands = feed.brands;
    alarmDays = feed.alarmDays;
  }

  const { events, names } = await loadFeedData();
  const picked = events.filter((e) => {
    if (feedToken !== null) return brands!.includes(e.brandId); // 구독 브랜드가 없으면 빈 캘린더
    return eventId ? e.id === eventId : !brands?.length || brands.includes(e.brandId);
  });

  const body = buildCalendar(picked, names, { name: feedToken !== null ? "세일캘린더 · 내 알림" : "세일캘린더", alarmDays });
  const filename = feedToken !== null ? "salecal-my" : eventId ? eventId.replace(/[^\w.-]/g, "_") : "salecal";

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${filename}.ics"`,
      ...(feedToken !== null && { "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" }),
    },
  });
}
