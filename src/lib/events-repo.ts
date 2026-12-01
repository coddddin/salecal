import "server-only";
import { collection, getDocs, getFirestore, query, where } from "firebase/firestore";
import { SEED_EVENTS } from "@/data/events";
import type { SaleEvent } from "@/data/types";
import { firebaseApp } from "./firebase";

export type EventSource = "firestore" | "seed" | "seed-fallback";

/**
 * 이벤트 조회 (from 이후에 끝나는 것만).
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
    return { events: snap.docs.map((d) => ({ ...(d.data() as SaleEvent), id: d.id })), source: "firestore" };
  } catch (err) {
    console.error("[events-repo] Firestore 읽기 실패, 예시 데이터 사용:", err);
    return { events: seed, source: "seed-fallback" };
  }
}
