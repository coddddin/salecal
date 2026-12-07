import { getApps, initializeApp, type FirebaseApp } from "firebase/app";

/**
 * 환경변수 값 정리: 앞뒤 공백, 줄바꿈(\r), 따옴표, 눈에 안 보이는 문자(BOM, 0폭 공백 등)를 제거.
 * (Windows 메모장 저장이나 채팅에서 복사할 때 섞여 들어오면 서버 요청 헤더가 깨진다)
 */
export function cleanEnv(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const cleaned = v.replace(/[^\x21-\x7E]/g, "").replace(/^["']|["']$/g, "");
  return cleaned || undefined;
}

const config = {
  apiKey: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_API_KEY),
  authDomain: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN),
  projectId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID),
  appId: cleanEnv(process.env.NEXT_PUBLIC_FIREBASE_APP_ID),
};

export const firebaseEnabled = Boolean(config.projectId && config.apiKey);

/** firebase/firestore 도 같은 이유로 필요할 때 불러온다 (첫 화면 번들에서 뺌) */
export const loadFirestore = () => import("firebase/firestore");

export function firebaseApp(): FirebaseApp | null {
  if (!firebaseEnabled) return null;
  return getApps()[0] ?? initializeApp(config);
}
