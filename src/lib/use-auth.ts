"use client";

import { FirebaseError } from "firebase/app";
import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signInWithRedirect, signOut, type User } from "firebase/auth";
import { doc, getDoc, getFirestore } from "firebase/firestore";
import { useEffect, useState } from "react";
import { firebaseApp } from "./firebase";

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
    return onAuthStateChanged(getAuth(app), async (user) => {
      if (!user) return setState({ user: null, isAdmin: false, loading: false });
      let isAdmin = false;
      try {
        isAdmin = (await getDoc(doc(getFirestore(app), "admins", user.uid))).exists();
      } catch {
        // 권한 오류 등 → 관리자가 아님으로 처리
      }
      setState({ user, isAdmin, loading: false });
    });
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
  // 버튼을 여러 번 눌러도 팝업은 하나만
  pending ??= signInWithPopup(getAuth(app), new GoogleAuthProvider())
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
        await signInWithRedirect(getAuth(app), new GoogleAuthProvider());
        return null;
      }
      console.warn("[auth] 로그인 실패:", err);
      return AUTH_ERRORS[code] ?? `로그인에 실패했어요 (${code || "알 수 없는 오류"})`;
    },
  );
}

export async function logout() {
  const app = firebaseApp();
  if (app) await signOut(getAuth(app));
}
