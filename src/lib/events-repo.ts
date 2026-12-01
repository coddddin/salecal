import "server-only";
import { collection, getDocs, getFirestore, query, where } from "firebase/firestore";
import { BRANDS } from "@/data/brands";
import { SEED_EVENTS } from "@/data/events";
import type { Brand, SaleEvent } from "@/data/types";
import { firebaseApp } from "./firebase";

export type EventSource = "firestore" | "seed" | "seed-fallback";

/**
 * 이벤트 조회 (from 이후에 끝나는 것만, 신고로 숨겨진 것 제외).
 * - Firebase 설정 없음 → 예시 데이터
 * - Firestore 오류(권한, 네트워크) 또는 아직 비어 있음 → 예시 데이터로 대체하고 로그
 */
export async function listEvents(from: string): Promise<{ events: SaleEvent[]; source: EventSource }> {
  const seed = SEED_EVENTS.filter((e) => e.end >= from);
  const app = firebaseApp();
  if (!app) return { events: seed, source: "seed" };

  try {
    const snap = await getDocs(query(collection(getFirestore(app), "events"), where("end", ">=", from)));
    if (snap.empty) return { events: seed, source: "seed-fallback" };
    const events = snap.docs.map((d) => ({ ...(d.data() as SaleEvent), id: d.id })).filter((e) => !e.hidden);
    return { events, source: "firestore" };
  } catch (err) {
    console.error("[events-repo] Firestore 읽기 실패, 예시 데이터 사용:", err);
    return { events: seed, source: "seed-fallback" };
  }
}

/** 기본 브랜드 + Firestore `brands` (요청으로 추가된 사이트, 수정된 정보가 우선) */
export async function listBrands(): Promise<Brand[]> {
  const app = firebaseApp();
  if (!app) return BRANDS;
  try {
    const snap = await getDocs(collection(getFirestore(app), "brands"));
    const merged = new Map(BRANDS.map((b) => [b.id, b]));
    for (const d of snap.docs) merged.set(d.id, { ...(d.data() as Omit<Brand, "id">), id: d.id });
    return [...merged.values()];
  } catch (err) {
    console.error("[events-repo] 브랜드 읽기 실패, 기본 목록 사용:", err);
    return BRANDS;
  }
}
