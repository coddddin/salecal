import type { Brand, Category, CategoryId } from "./types";

export const CATEGORIES: Category[] = [
  { id: "beauty", label: "뷰티" },
  { id: "fashion", label: "패션" },
  { id: "marketplace", label: "종합몰" },
  { id: "game", label: "게임" },
  { id: "living", label: "리빙" },
  { id: "food", label: "식품" },
];

export const CATEGORY_LABEL: Record<CategoryId, string> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c.label]),
) as Record<CategoryId, string>;

export const BRANDS: Brand[] = [
  { id: "oliveyoung", name: "올리브영", category: "beauty", url: "https://www.oliveyoung.co.kr" },
  { id: "musinsa", name: "무신사", category: "fashion", url: "https://www.musinsa.com" },
  { id: "29cm", name: "29CM", category: "fashion", url: "https://www.29cm.co.kr" },
  { id: "coupang", name: "쿠팡", category: "marketplace", url: "https://www.coupang.com" },
  { id: "11st", name: "11번가", category: "marketplace", url: "https://www.11st.co.kr" },
  { id: "gmarket", name: "G마켓", category: "marketplace", url: "https://www.gmarket.co.kr" },
  { id: "steam", name: "Steam", category: "game", url: "https://store.steampowered.com" },
  { id: "ohou", name: "오늘의집", category: "living", url: "https://ohou.se" },
  { id: "kurly", name: "컬리", category: "food", url: "https://www.kurly.com" },
];

export const BRAND_BY_ID: Record<string, Brand> = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
