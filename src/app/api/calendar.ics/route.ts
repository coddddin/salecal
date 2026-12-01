import type { SaleEvent } from "@/data/types";
import { addDays, todayKST } from "@/lib/dates";
import { listBrands, listEvents } from "@/lib/events-repo";


const esc = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\n/g, "\\n");
const ymd = (d: string) => d.replaceAll("-", "");

function vevent(e: SaleEvent, stamp: string, names: Record<string, string>) {
  const brand = names[e.brandId] ?? e.brandId;
  const status = e.status === "expected" ? "[예상] " : "";
  return [
    "BEGIN:VEVENT",
    `UID:${e.id}@salecal`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(e.start)}`,
    `DTEND;VALUE=DATE:${ymd(addDays(e.end, 1))}`, // 종일 일정은 종료일 다음 날
    `SUMMARY:${esc(`${status}${e.title.includes(brand) ? "" : `${brand} `}${e.title}`)}`,
    `DESCRIPTION:${esc(`${e.summary ?? ""}\n출처: ${e.sourceUrl}`)}`,
    `URL:${e.sourceUrl}`,
    "TRANSP:TRANSPARENT",
    "END:VEVENT",
  ].join("\r\n");
}

/** /api/calendar.ics?brands=steam,musinsa  또는  ?event=<id> */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const brands = url.searchParams.get("brands")?.split(",").filter(Boolean);
  const eventId = url.searchParams.get("event");

  const [{ events }, brandList] = await Promise.all([listEvents(addDays(todayKST(), -31)), listBrands()]);
  const names = Object.fromEntries(brandList.map((b) => [b.id, b.name]));
  const picked = events.filter((e) => (eventId ? e.id === eventId : !brands?.length || brands.includes(e.brandId)));

  const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
  const body = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//salecal//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "X-WR-CALNAME:세일캘린더",
    "X-WR-TIMEZONE:Asia/Seoul",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    ...picked.map((e) => vevent(e, stamp, names)),
    "END:VCALENDAR",
    "",
  ].join("\r\n");

  return new Response(body, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `inline; filename="${eventId ? eventId : "salecal"}.ics"`,
    },
  });
}
