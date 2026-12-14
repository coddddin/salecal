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
  { id: "oliveyoung", name: "올리브영", category: "beauty", url: "https://www.oliveyoung.co.kr", aliases: ["올리브영", "올영"] },
  { id: "musinsa", name: "무신사", category: "fashion", url: "https://www.musinsa.com", aliases: ["무신사"] },
  { id: "29cm", name: "29CM", category: "fashion", url: "https://www.29cm.co.kr", aliases: ["29CM", "이십구센티미터"] },
  { id: "coupang", name: "쿠팡", category: "marketplace", url: "https://www.coupang.com", aliases: ["쿠팡"] },
  { id: "11st", name: "11번가", category: "marketplace", url: "https://www.11st.co.kr", aliases: ["11번가"] },
  { id: "gmarket", name: "G마켓", category: "marketplace", url: "https://www.gmarket.co.kr", aliases: ["G마켓", "지마켓", "Gmarket"] },
  { id: "steam", name: "Steam", category: "game", url: "https://store.steampowered.com", aliases: ["스팀", "Steam"] },
  { id: "ohou", name: "오늘의집", category: "living", url: "https://ohou.se", aliases: ["오늘의집"] },
  { id: "kurly", name: "컬리", category: "food", url: "https://www.kurly.com", aliases: ["컬리", "마켓컬리"] },
  { id: "ssg", name: "SSG", category: "marketplace", url: "https://www.ssg.com", aliases: ["SSG닷컴", "SSG", "쓱닷컴"] },
  { id: "lotteon", name: "롯데ON", category: "marketplace", url: "https://www.lotteon.com", aliases: ["롯데온", "롯데ON", "LOTTEON"] },
  { id: "lotteshopping", name: "롯데백화점", category: "fashion", url: "https://www.lotteshopping.com", aliases: ["롯데백화점"] },
  { id: "hyundaidept", name: "현대백화점", category: "fashion", url: "https://www.ehyundai.com", aliases: ["현대백화점"] },
  { id: "ably", name: "에이블리", category: "fashion", url: "https://a-bly.com", aliases: ["에이블리"] },
  { id: "amazon", name: "아마존", category: "marketplace", url: "https://www.amazon.com", aliases: ["아마존", "Amazon"] },
  { id: "epic", name: "에픽게임즈", category: "game", url: "https://store.epicgames.com", aliases: ["에픽게임즈", "에픽 게임즈", "Epic Games"] },
  { id: "playstation", name: "플레이스테이션", category: "game", url: "https://store.playstation.com", aliases: ["플레이스테이션", "PS스토어", "PlayStation"] },
  { id: "zigzag", name: "지그재그", category: "fashion", url: "https://zigzag.kr", aliases: ["지그재그", "ZIGZAG"] },
  { id: "uniqlo", name: "유니클로", category: "fashion", url: "https://www.uniqlo.com/kr/ko", aliases: ["유니클로", "UNIQLO"] },
  { id: "zara", name: "자라", category: "fashion", url: "https://www.zara.com/kr", aliases: ["자라", "ZARA"] },
  { id: "nike", name: "나이키", category: "fashion", url: "https://www.nike.com/kr", aliases: ["나이키", "Nike"] },
  // 대표 이름(첫 alias)은 새 행사 찾기 검색어라 "네이버"보다 좁은 "네이버플러스 스토어"로 둔다
  { id: "naver", name: "네이버", category: "marketplace", url: "https://shopping.naver.com", aliases: ["네이버플러스 스토어", "네이버", "네이버쇼핑"] },
];

export const BRAND_BY_ID: Record<string, Brand> = Object.fromEntries(BRANDS.map((b) => [b.id, b]));
