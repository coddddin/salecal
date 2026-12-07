/**
 * 브라우저 웹 푸시: 서비스 워커 등록, 구독/해지, Firestore 저장.
 * 구독 정보는 users/{uid}/pushSubs/{endpoint 해시} 에 둔다 (본인만 읽기·쓰기, 보내기는 crawler/notify.ts).
 */
import { deleteDoc, doc, getFirestore, serverTimestamp, setDoc } from "firebase/firestore";
import { firebaseApp } from "./firebase";

export const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY?.trim() || "";
/** 배포에 VAPID 공개키가 있어야 푸시 UI를 보인다 */
export const pushConfigured = VAPID_PUBLIC_KEY.length > 0;

export function pushSupported(): boolean {
  return typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
}

export function isIOS(): boolean {
  if (typeof navigator === "undefined") return false;
  // iPadOS는 Mac처럼 보이므로 터치 지원으로 구분
  return /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
}

/** 홈 화면에 설치된 앱으로 열렸는지 */
export function isStandalone(): boolean {
  if (typeof window === "undefined") return false;
  return window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

export function registerServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return Promise.resolve(null);
  return navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" }).catch((err) => {
    console.warn("[push] 서비스 워커 등록 실패:", err);
    return null;
  });
}

function urlBase64ToUint8Array(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const out = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

async function subId(endpoint: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(endpoint));
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
}

export async function currentSubscription(): Promise<PushSubscription | null> {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration("/");
  return (await reg?.pushManager.getSubscription()) ?? null;
}

/** 알림 권한을 묻고 구독한 뒤 Firestore에 저장 */
export async function enablePush(uid: string): Promise<void> {
  const app = firebaseApp();
  if (!app) throw new Error("Firebase 설정이 없어요.");
  const permission = await Notification.requestPermission();
  if (permission !== "granted") throw new Error(permission === "denied" ? "denied" : "dismissed");
  const reg = (await registerServiceWorker()) ?? (await navigator.serviceWorker.ready);
  await navigator.serviceWorker.ready;
  const sub =
    (await reg.pushManager.getSubscription()) ??
    (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) }));
  const json = sub.toJSON();
  if (!json.endpoint || !json.keys?.p256dh || !json.keys?.auth) throw new Error("구독 정보를 만들지 못했어요.");
  await setDoc(doc(getFirestore(app), "users", uid, "pushSubs", await subId(json.endpoint)), {
    endpoint: json.endpoint,
    p256dh: json.keys.p256dh,
    auth: json.keys.auth,
    createdAt: serverTimestamp(),
  });
}

/** 이 기기의 구독 해지 + Firestore에서 삭제 */
export async function disablePush(uid: string): Promise<void> {
  const sub = await currentSubscription();
  if (!sub) return;
  const id = await subId(sub.endpoint);
  await sub.unsubscribe().catch(() => {});
  const app = firebaseApp();
  if (app) await deleteDoc(doc(getFirestore(app), "users", uid, "pushSubs", id));
}
