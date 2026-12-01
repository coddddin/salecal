import "server-only";
import { collection, getDocs, getFirestore, query, where } from "firebase/firestore";
import { SEED_EVENTS } from "@/data/events";
import type { SaleEvent } from "@/data/types";
import { firebaseApp } from "./firebase";

/**
 * 이벤트 조회. Firebase 환경변수가 있으면 Firestore `events` 컬렉션을,
 * 없으면 예시 시드 데이터를 쓴다. (from 이후에 끝나는 이벤트만)
 */
export async function listEvents(from: string): Promise<{ events: SaleEvent[]; source: "firestore" | "seed" }> {
  const app = firebaseApp();
  if (!app) {
    return { events: SEED_EVENTS.filter((e) => e.end >= from), source: "seed" };
  }
  const snap = await getDocs(query(collection(getFirestore(app), "events"), where("end", ">=", from)));
  return { events: snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SaleEvent, "id">) })), source: "firestore" };
}
