import "server-only";
import { collection, doc, getDoc, getDocs, getFirestore, query, where } from "firebase/firestore";
import { BRANDS } from "@/data/brands";
import { SEED_EVENTS } from "@/data/events";
import type { Brand, SaleEvent } from "@/data/types";
import { toAlarmDays, type AlarmDays } from "./ics";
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

/** 한 브랜드의 모든 일정 (지난 일정 포함, 숨김 제외, 시작일 순). Firestore를 못 읽으면 예시 데이터에서 걸러 낸다 */
export async function listBrandEvents(brandId: string): Promise<{ events: SaleEvent[]; source: EventSource }> {
  const bySeed = () => SEED_EVENTS.filter((e) => e.brandId === brandId && !e.hidden);
  const byStart = (a: SaleEvent, b: SaleEvent) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0);
  const app = firebaseApp();
  if (!app) return { events: bySeed().sort(byStart), source: "seed" };
  try {
    const snap = await getDocs(query(collection(getFirestore(app), "events"), where("brandId", "==", brandId)));
    if (snap.empty) return { events: bySeed().sort(byStart), source: "seed-fallback" };
    const events = snap.docs.map((d) => ({ ...(d.data() as SaleEvent), id: d.id })).filter((e) => !e.hidden);
    return { events: events.sort(byStart), source: "firestore" };
  } catch (err) {
    console.error("[events-repo] 브랜드 일정 읽기 실패, 예시 데이터 사용:", err);
    return { events: bySeed().sort(byStart), source: "seed-fallback" };
  }
}

/** 일정 하나 (공유 페이지용). 숨김이거나 없으면 null. Firestore를 못 읽으면 예시 데이터에서 찾는다 */
export async function getEvent(id: string): Promise<SaleEvent | null> {
  const fromSeed = () => SEED_EVENTS.find((e) => e.id === id && !e.hidden) ?? null;
  const app = firebaseApp();
  if (!app) return fromSeed();
  try {
    const snap = await getDoc(doc(getFirestore(app), "events", id));
    if (!snap.exists()) return fromSeed();
    const e = { ...(snap.data() as SaleEvent), id: snap.id };
    return e.hidden ? null : e;
  } catch (err) {
    console.error("[events-repo] 일정 읽기 실패, 예시 데이터에서 찾음:", err);
    return fromSeed();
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

export interface FeedSettings {
  brands: string[];
  alarmDays: AlarmDays;
}

/**
 * 개인 피드 설정 `feeds/{token}` 읽기 (규칙상 문서 하나 get만 허용, 목록은 불가).
 * 없는 토큰이거나 Firebase 설정이 없으면 null. 네트워크·권한 오류는 그대로 던진다.
 * uid 등 다른 필드는 돌려주지 않는다.
 */
export async function getFeedSettings(token: string): Promise<FeedSettings | null> {
  const app = firebaseApp();
  if (!app) return null;
  const snap = await getDoc(doc(getFirestore(app), "feeds", token));
  if (!snap.exists()) return null;
  const data = snap.data();
  const brands = Array.isArray(data.brands) ? data.brands.filter((b): b is string => typeof b === "string") : [];
  return { brands, alarmDays: toAlarmDays(data.alarmDays) };
}
