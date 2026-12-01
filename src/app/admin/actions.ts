"use server";

import { revalidateTag } from "next/cache";

let last = 0;

/**
 * 관리자가 일정을 저장한 뒤 달력 캐시를 갱신한다.
 * 데이터 쓰기 권한은 Firestore 규칙이 막고 있고, 이 함수는 캐시만 비우므로
 * 남용을 막기 위해 10초에 한 번만 실행한다.
 */
export async function refreshEvents(): Promise<void> {
  const now = Date.now();
  if (now - last < 10_000) return;
  last = now;
  revalidateTag("events", "max");
}
