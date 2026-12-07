"use client";

import { FirebaseError } from "firebase/app";
import type { User } from "firebase/auth";
import { useEffect, useState } from "react";
import { firebaseApp, loadFirestore } from "./firebase";

type AuthModule = typeof import("firebase/auth");
let authModule: AuthModule | null = null;
let authLoading: Promise<AuthModule> | null = null;

/**
 * firebase/auth 는 용량이 커서(전체 JS의 4할 가까이) 첫 화면 번들에 넣지 않고, 화면이 뜬 뒤에 따로 받는다.
 * useAuth 가 마운트되면서 미리 받아 두므로 로그인 버튼을 누를 때는 이미 불러와져 있어(팝업이 막히지 않게 동기 호출) 바로 쓴다.
 */
function loadAuth(): Promise<AuthModule> {
  authLoading ??= import("firebase/auth").then((m) => (authModule = m));
  return authLoading;
}

export interface AuthState {
  user: User | null;
  isAdmin: boolean;
  loading: boolean;
}

export function useAuth(): AuthState {
  const [state, setState] = useState<AuthState>({ user: null, isAdmin: false, loading: true });

  useEffect(() => {
    const app = firebaseApp();
    if (!app) {
      queueMicrotask(() => setState({ user: null, isAdmin: false, loading: false }));
      return;
    }
    let off: (() => void) | undefined;
    let cancelled = false;
    loadAuth()
      .then((auth) => {
        if (cancelled) return;
        off = auth.onAuthStateChanged(auth.getAuth(app), async (user) => {
          if (!user) return setState({ user: null, isAdmin: false, loading: false });
          let isAdmin = false;
          try {
            const fs = await loadFirestore();
            isAdmin = (await fs.getDoc(fs.doc(fs.getFirestore(app), "admins", user.uid))).exists();
          } catch {
            // 권한 오류 등 → 관리자가 아님으로 처리
          }
          setState({ user, isAdmin, loading: false });
        });
      })
      .catch((err: unknown) => {
        console.warn("[auth] 로그인 모듈을 불러오지 못했어요:", err);
        setState({ user: null, isAdmin: false, loading: false });
      });
    return () => {
      cancelled = true;
      off?.();
    };
  }, []);

  return state;
}

const AUTH_ERRORS: Record<string, string> = {
  "auth/configuration-not-found": "Firebase 콘솔에서 Authentication → 로그인 방법 → Google을 사용 설정해 주세요.",
  "auth/operation-not-allowed": "Firebase 콘솔에서 Google 로그인이 꺼져 있어요. 사용 설정해 주세요.",
  "auth/unauthorized-domain": "이 주소가 승인된 도메인이 아니에요. Authentication → 설정 → 승인된 도메인에 추가해 주세요.",
  "auth/network-request-failed": "네트워크 오류로 로그인하지 못했어요. 잠시 후 다시 시도해 주세요.",
};

/** 사용자가 창을 닫았거나 중복 요청이 취소된 경우: 오류로 보지 않음 */
const IGNORED = new Set(["auth/popup-closed-by-user", "auth/cancelled-popup-request", "auth/user-cancelled"]);

let pending: Promise<void> | null = null;

/** Google 로그인. 실패 시 사용자에게 보여줄 한국어 메시지를 반환 (성공/취소면 null) */
export function signInWithGoogle(): Promise<string | null> {
  const app = firebaseApp();
  if (!app) return Promise.resolve("Firebase 설정이 없습니다 (.env 확인)");
  // 버튼을 여러 번 눌러도 팝업은 하나만. 모듈이 이미 있으면 동기로 호출해 사용자 클릭 직후에 팝업을 연다.
  const auth = authModule;
  pending ??= (auth ? Promise.resolve(auth) : loadAuth())
    .then((m) => m.signInWithPopup(m.getAuth(app), new m.GoogleAuthProvider()))
    .then(() => undefined)
    .finally(() => {
      pending = null;
    });
  return pending.then(
    () => null,
    async (err: unknown) => {
      const code = err instanceof FirebaseError ? err.code : "";
      if (IGNORED.has(code)) return null;
      if (code === "auth/popup-blocked") {
        const m = await loadAuth();
        await m.signInWithRedirect(m.getAuth(app), new m.GoogleAuthProvider());
        return null;
      }
      console.warn("[auth] 로그인 실패:", err);
      return AUTH_ERRORS[code] ?? `로그인에 실패했어요 (${code || "알 수 없는 오류"})`;
    },
  );
}

export type LoginProvider = "google" | "kakao";

/**
 * 카카오 로그인 버튼을 보일지. 서버 설정(KAKAO_REST_API_KEY, FIREBASE_SERVICE_ACCOUNT)을 마친 뒤
 * NEXT_PUBLIC_KAKAO_LOGIN=1 을 넣고 다시 배포하면 켜진다 (빌드할 때 값이 박힘).
 */
export const kakaoLoginEnabled = process.env.NEXT_PUBLIC_KAKAO_LOGIN === "1";

/** 지금 주소(경로+쿼리)에서 ?login=… 알림 값만 뺀 것 */
export function currentReturnTo(): string {
  const url = new URL(window.location.href);
  url.searchParams.delete("login");
  return url.pathname + url.search;
}

/**
 * 로그인. Google은 팝업, 카카오는 서버(/api/auth/kakao/start)로 이동했다가 /auth/kakao 에서 돌아온다.
 * 실패 시 사용자에게 보여줄 한국어 메시지를 반환 (성공/취소/페이지 이동이면 null)
 */
export async function signIn(provider: LoginProvider): Promise<string | null> {
  if (provider === "google") return signInWithGoogle();
  if (!firebaseApp()) return "Firebase 설정이 없습니다 (.env 확인)";
  // API 라우트(서버 302 → 카카오)로 가는 전체 페이지 이동이라 router.push 가 아니다
  // eslint-disable-next-line @next/next/no-location-assign-relative-destination
  window.location.assign(`/api/auth/kakao/start?returnTo=${encodeURIComponent(currentReturnTo())}`);
  return null;
}

export async function logout() {
  const app = firebaseApp();
  if (!app) return;
  const m = await loadAuth();
  await m.signOut(m.getAuth(app));
}
