import { cacheLife, cacheTag } from "next/cache";
import { BrandsProvider } from "@/components/brands-context";
import { SaleCalendar } from "@/components/calendar/sale-calendar";
import { SubscriptionProvider } from "@/components/subscription-context";
import { addDays, todayKST } from "@/lib/dates";
import { listBrands, listEvents } from "@/lib/events-repo";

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
