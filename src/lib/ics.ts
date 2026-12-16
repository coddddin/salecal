/**
 * iCalendar(RFC 5545) 문자열 만들기. Next.js·Firebase에 의존하지 않는 순수 함수만 둔다 (테스트용).
 */
import type { SaleEvent } from "@/data/types";
import { addDays, diffDays } from "./dates";
import { displayTitle } from "./display";

/** 알림 시점: 당일 / 1일 전 / 2일 전 / 3일 전 / 7일 전 */
export const ALARM_DAYS = [0, 1, 2, 3, 7] as const;
export type AlarmDays = (typeof ALARM_DAYS)[number];

export function toAlarmDays(v: unknown): AlarmDays {
  return (ALARM_DAYS as readonly unknown[]).includes(v) ? (v as AlarmDays) : 1;
}

/** TEXT 값 이스케이프 (RFC 5545 3.3.11): \ ; , 줄바꿈. 그 밖의 제어 문자는 지운다. */
export function escapeText(s: string): string {
  return s
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n")
    .replace(/[\u0000-\u0008\u000a-\u001f\u007f]/g, "");
}

const encoder = new TextEncoder();
const octets = (s: string) => encoder.encode(s).length;

/**
 * 한 줄이 75옥텟을 넘으면 접는다 (RFC 5545 3.1). 이어지는 줄은 공백 하나로 시작하며
 * 그 공백도 75옥텟에 포함된다. UTF-8 글자(한글 3옥텟, 이모지 4옥텟)는 중간에서 자르지 않는다.
 */
export function foldLine(line: string): string {
  if (octets(line) <= 75) return line;
  const out: string[] = [];
  let cur = "";
  let size = 0;
  for (const ch of line) {
    const n = octets(ch);
    const limit = out.length === 0 ? 75 : 74; // 이어지는 줄은 앞의 공백 1옥텟 제외
    if (size + n > limit) {
      out.push(cur);
      cur = "";
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join("\r\n ");
}

const ymd = (d: string) => d.replaceAll("-", "");

/** 기간(일) 표기: 0 → PT0S, 양수 → P{n}D, 음수 → -P{n}D */
function dayDuration(n: number): string {
  if (n === 0) return "PT0S";
  return `${n < 0 ? "-" : ""}P${Math.abs(n)}D`;
}

/**
 * 알림(VALARM) 블록들. 종일 일정이라 시작일 0시 기준.
 * - 시작 알림: alarmDays일 전 (TRIGGER:-P{n}D, 당일은 PT0S)
 * - 3일 이상 이어지는 세일이면 종료 전날 "곧 종료" 알림 하나 더
 */
export function valarms(e: Pick<SaleEvent, "start" | "end">, title: string, alarmDays: AlarmDays): string[][] {
  const startMsg = alarmDays === 0 ? `오늘 시작: ${title}` : `${alarmDays}일 후 시작: ${title}`;
  const alarms = [["BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:${dayDuration(-alarmDays)}`, `DESCRIPTION:${escapeText(startMsg)}`, "END:VALARM"]];
  const span = diffDays(e.start, e.end); // 시작일과 종료일 사이 일수 (같은 날이면 0)
  if (span + 1 > 2) {
    // 종료 전날 0시 = 시작일 0시 + (span - 1)일
    alarms.push(["BEGIN:VALARM", "ACTION:DISPLAY", `TRIGGER:${dayDuration(span - 1)}`, `DESCRIPTION:${escapeText(`곧 종료: ${title} (내일 마감)`)}`, "END:VALARM"]);
  }
  return alarms;
}

export function eventTitle(e: SaleEvent, names: Record<string, string>): string {
  const brand = names[e.brandId] ?? e.brandId;
  const status = e.status === "expected" ? "[예상] " : "";
  const title = displayTitle(e.title);
  return `${status}${title.includes(brand) ? "" : `${brand} `}${title}`;
}

export function vevent(e: SaleEvent, stamp: string, names: Record<string, string>, alarmDays?: AlarmDays): string[] {
  const title = eventTitle(e, names);
  const summary = e.discount ? `${title} · ${e.discount}` : title;
  const description = [e.discount ? `할인: ${e.discount}` : "", e.summary ?? "", `출처: ${e.sourceUrl}`].filter(Boolean).join("\n");
  return [
    "BEGIN:VEVENT",
    `UID:${e.id}@salecal`,
    `DTSTAMP:${stamp}`,
    `DTSTART;VALUE=DATE:${ymd(e.start)}`,
    `DTEND;VALUE=DATE:${ymd(addDays(e.end, 1))}`, // 종일 일정은 종료일 다음 날
    `SUMMARY:${escapeText(summary)}`,
    `DESCRIPTION:${escapeText(description)}`,
    `URL:${e.sourceUrl.replace(/[\r\n]/g, "")}`,
    "TRANSP:TRANSPARENT",
    ...(alarmDays === undefined ? [] : valarms(e, title, alarmDays).flat()),
    "END:VEVENT",
  ];
}

/** "20261202T010203Z" 형식 */
export function icsStamp(d = new Date()): string {
  return d.toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
}

export function buildCalendar(
  events: SaleEvent[],
  names: Record<string, string>,
  opts: { name?: string; alarmDays?: AlarmDays; now?: Date } = {},
): string {
  const stamp = icsStamp(opts.now);
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//salecal//KO",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    `X-WR-CALNAME:${escapeText(opts.name ?? "세일캘린더")}`,
    "X-WR-TIMEZONE:Asia/Seoul",
    "REFRESH-INTERVAL;VALUE=DURATION:PT6H",
    ...events.flatMap((e) => vevent(e, stamp, names, opts.alarmDays)),
    "END:VCALENDAR",
  ];
  return lines.map(foldLine).join("\r\n") + "\r\n";
}
