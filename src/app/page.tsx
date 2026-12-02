import type { Metadata } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { BrandsProvider } from "@/components/brands-context";
import { SaleCalendar } from "@/components/calendar/sale-calendar";
import { SubscriptionProvider } from "@/components/subscription-context";
import { addDays, todayKST } from "@/lib/dates";
import { listBrands, listEvents } from "@/lib/events-repo";

// 대표 주소 지정 (?brands= 같은 쿼리가 붙은 주소가 따로 색인되지 않도록)
export const metadata: Metadata = { alternates: { canonical: "/" } };

async function loadCalendar() {
  "use cache";
  cacheLife({ stale: 300, revalidate: 600, expire: 3600 }); // 10분마다 다시 읽기
  cacheTag("events"); // 관리자 저장 시 즉시 갱신
  const today = todayKST();
  const [{ events, source }, brands] = await Promise.all([listEvents(addDays(today, -62)), listBrands()]);
  return { today, events, source, brands };
}

export default async function Home() {
  const { today, events, source, brands } = await loadCalendar();
  return (
    <BrandsProvider brands={brands}>
      <SubscriptionProvider>
        <SaleCalendar events={events} today={today} isSample={source !== "firestore" || events.some((e) => e.sample)} />
      </SubscriptionProvider>
    </BrandsProvider>
  );
}
