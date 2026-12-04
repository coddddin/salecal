import type { MetadataRoute } from "next";
import { listBrands } from "@/lib/events-repo";
import { SITE_URL } from "@/lib/site";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const brands = await listBrands();
  return [
    { url: SITE_URL, changeFrequency: "daily", priority: 1 },
    ...brands.map((b) => ({ url: `${SITE_URL}/brand/${encodeURIComponent(b.id)}`, changeFrequency: "daily" as const, priority: 0.7 })),
  ];
}
