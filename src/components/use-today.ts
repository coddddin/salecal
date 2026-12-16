"use client";

import { useSyncExternalStore } from "react";
import { todayKST } from "@/lib/dates";

/**
 * 서버가 준 오늘 날짜를 브라우저의 오늘(KST)로 바로잡는다.
 * 페이지 데이터는 캐시돼 있어 배포·캐시 시점의 날짜가 굳을 수 있는데,
 * D-day처럼 날짜에 민감한 표시는 실제 오늘 기준으로 다시 계산해야 한다.
 * 하이드레이션 중에는 서버 값을 써서 불일치를 피하고, 자정이 지나면 갱신한다.
 */
function subscribe(cb: () => void) {
  const id = setInterval(cb, 60_000);
  return () => clearInterval(id);
}

export function useToday(serverToday: string): string {
  return useSyncExternalStore(subscribe, () => todayKST(), () => serverToday);
}
