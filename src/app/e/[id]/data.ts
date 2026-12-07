import { cacheLife, cacheTag } from "next/cache";
import { addDays, todayKST } from "@/lib/dates";
import { getEvent, listBrands, listEvents } from "@/lib/events-repo";

/** 공유 페이지·미리보기 이미지가 같이 쓰는 데이터 (10분 캐시, 관리자 저장 시 갱신) */
export async function loadShared(id: string) {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  cacheTag("events");
  const [event, brands] = await Promise.all([getEvent(id), listBrands()]);
  const brand = event ? (brands.find((b) => b.id === event.brandId) ?? null) : null;
  return { today: todayKST(), event, brand };
}

/** 빌드 때 미리 만들 공유 페이지: 지난 31일 이후로 끝나는 일정 */
export async function shareableIds(): Promise<string[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 });
  cacheTag("events");
  const { events } = await listEvents(addDays(todayKST(), -31));
  return events.map((e) => e.id);
}
