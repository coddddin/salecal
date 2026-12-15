import type { MetadataRoute } from "next";
import { cacheLife, cacheTag } from "next/cache";
import { addDays, todayKST } from "@/lib/dates";
import { listBrands, listEvents } from "@/lib/events-repo";
import { eventPath } from "@/lib/share";
import { SITE_URL } from "@/lib/site";

async function loadSitemap() {
  "use cache";
  cacheLife({ stale: 3600, revalidate: 3600, expire: 86400 });
  cacheTag("events");
  const [brands, { events, source }] = await Promise.all([listBrands(), listEvents(addDays(todayKST(), -31))]);
  // 예시 데이터는 색인하지 않음
  const shared = source === "firestore" ? events.filter((e) => !e.sample).map((e) => e.id) : [];
  return { brands: brands.map((b) => b.id), shared };
}

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { brands, shared } = await loadSitemap();
  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    { url: `${SITE_URL}/privacy`, changeFrequency: "monthly", priority: 0.3 },
    ...shared.map((id) => ({ url: `${SITE_URL}${eventPath(id)}`, changeFrequency: "daily" as const, priority: 0.5 })),
    ...brands.map((id) => ({ url: `${SITE_URL}/brand/${encodeURIComponent(id)}`, changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}
