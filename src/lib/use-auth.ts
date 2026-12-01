"use client";

import { GoogleAuthProvider, getAuth, onAuthStateChanged, signInWithPopup, signOut, type User } from "firebase/auth";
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

export async function signInWithGoogle() {
  const app = firebaseApp();
  if (!app) throw new Error("Firebase 설정이 없습니다 (.env.local 확인)");
  await signInWithPopup(getAuth(app), new GoogleAuthProvider());
}

export async function logout() {
  const app = firebaseApp();
  if (app) await signOut(getAuth(app));
}
