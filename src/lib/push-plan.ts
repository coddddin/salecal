/**
 * 웹 푸시 알림 계획: 오늘(KST) 누구에게 어떤 알림을 보낼지 정한다.
 * Next.js·Firebase에 의존하지 않는 순수 함수만 둔다 (crawler/notify.ts가 쓰고, 테스트도 여기만 본다).
 *
 * 규칙은 캘린더 구독(src/lib/ics.ts valarms)과 같다.
 * - 예상→확정: 지난 실행에서 예상이던 일정이 확정으로 바뀌면 한 번 알린다 (confirmedIds).
 * - 시작 알림: 시작 alarmDays일 전. 그날 수집이 빠졌거나 일정이 늦게 등록됐으면 시작일까지는 늦게라도 보낸다.
 * - 곧 종료: 3일 이상 이어지는 세일은 종료 전날 (전날을 놓치면 종료 당일 "오늘 마감").
 * 같은 알림은 key로 한 번만 보낸다 (날짜가 바뀌면 key도 바뀌어 다시 알림).
 */
import type { SaleEvent } from "../data/types";
import { addDays, diffDays } from "./dates";
import { eventTitle, type AlarmDays } from "./ics";

export interface PushUser {
  uid: string;
  brands: string[];
  alarmDays: AlarmDays;
}

export interface PlannedPush {
  uid: string;
  /** 중복 방지 키 (사용자 안에서 유일) */
  key: string;
  title: string;
  body: string;
  /** 알림을 누르면 열 주소 (사이트 기준 경로) */
  url: string;
  /** 같은 tag의 알림은 기기에서 하나로 합쳐진다 */
  tag: string;
}

/** 한 사람에게 한 번에 보내는 최대 개수 (나머지는 하나로 묶음) */
export const MAX_PER_USER = 4;

/** 알림 대상이 되는 일정: 숨김·예시가 아닌 것 */
export function notifiable(e: SaleEvent): boolean {
  return !e.hidden && !e.sample;
}

export function planForUser(
  user: PushUser,
  events: SaleEvent[],
  today: string,
  names: Record<string, string>,
  /** 이번 실행에서 예상→확정으로 바뀐 일정 id */
  confirmedIds: ReadonlySet<string> = new Set(),
): PlannedPush[] {
  const out: PlannedPush[] = [];
  for (const e of events) {
    if (!notifiable(e) || !user.brands.includes(e.brandId)) continue;
    const title = eventTitle(e, names);
    const url = `/?event=${encodeURIComponent(e.id)}`;
    const span = diffDays(e.start, e.end) + 1; // 진행 일수

    // 예상→확정 전환: 시작 알림보다 먼저, 한 번만 (key로 중복 방지)
    if (confirmedIds.has(e.id) && e.status === "confirmed" && e.end >= today) {
      const left = diffDays(today, e.start);
      const when = left < 0 ? "진행 중" : left === 0 ? "오늘 시작" : left === 1 ? "내일 시작" : `${left}일 후 시작`;
      out.push({
        uid: user.uid,
        key: `${e.id}:confirmed:${e.start}`,
        title: `확정됐어요 · ${title}`,
        body: [when, e.discount, `${e.start.slice(5).replace("-", "/")} ~ ${e.end.slice(5).replace("-", "/")}`].filter(Boolean).join(" · "),
        url,
        tag: `${e.id}:confirmed`,
      });
      continue;
    }

    // 시작 알림: [시작 - alarmDays, 시작] 사이면 보냄
    const left = diffDays(today, e.start);
    if (left >= 0 && left <= user.alarmDays) {
      const head = left === 0 ? "오늘 시작" : left === 1 ? "내일 시작" : `${left}일 후 시작`;
      out.push({
        uid: user.uid,
        key: `${e.id}:start:${e.start}`,
        title: `${head} · ${title}`,
        body: [e.discount, `${e.start.slice(5).replace("-", "/")} ~ ${e.end.slice(5).replace("-", "/")}`].filter(Boolean).join(" · "),
        url,
        tag: `${e.id}:start`,
      });
      continue; // 같은 날 시작·종료 알림이 겹치지 않게
    }

    // 곧 종료: 3일 이상 세일, 종료 전날~당일
    if (span >= 3 && (today === addDays(e.end, -1) || today === e.end)) {
      const last = today === e.end;
      out.push({
        uid: user.uid,
        key: `${e.id}:end:${e.end}`,
        title: `${last ? "오늘 마감" : "내일 마감"} · ${title}`,
        body: [e.discount, last ? "오늘이 마지막 날이에요" : "놓치기 전에 확인하세요"].filter(Boolean).join(" · "),
        url,
        tag: `${e.id}:end`,
      });
    }
  }
  return out;
}

/**
 * 이미 보낸 것을 빼고, 너무 많으면 앞의 (MAX_PER_USER - 1)개 + "외 N건" 묶음 하나로 줄인다.
 * 묶음에 들어간 알림도 보낸 것으로 기록되도록 keys에 모두 담는다.
 */
export function finalizeForUser(planned: PlannedPush[], sent: ReadonlySet<string>): { push: PlannedPush; keys: string[] }[] {
  const fresh = planned.filter((p) => !sent.has(p.key));
  if (fresh.length <= MAX_PER_USER) return fresh.map((p) => ({ push: p, keys: [p.key] }));
  const head = fresh.slice(0, MAX_PER_USER - 1);
  const rest = fresh.slice(MAX_PER_USER - 1);
  return [
    ...head.map((p) => ({ push: p, keys: [p.key] })),
    {
      push: {
        uid: rest[0].uid,
        key: rest.map((p) => p.key).join("|"),
        title: `관심 브랜드 세일 ${rest.length}건이 더 있어요`,
        body: rest.map((p) => p.title).slice(0, 3).join("\n"),
        url: "/",
        tag: "more",
      },
      keys: rest.map((p) => p.key),
    },
  ];
}
