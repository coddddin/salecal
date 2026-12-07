"use client";

import type { User } from "firebase/auth";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { newFeedToken } from "@/lib/feed-token";
import { firebaseApp, loadFirestore } from "@/lib/firebase";
import { toAlarmDays, type AlarmDays } from "@/lib/ics";
import { useAuth } from "@/lib/use-auth";

/** Firestore `users/{uid}` (본인만 읽기·쓰기) */
interface UserDoc {
  brands: string[];
  alarmDays: AlarmDays;
  feedToken: string | null;
}

interface SubscriptionValue {
  user: User | null;
  authLoading: boolean;
  /** 로그인 사용자의 구독 정보를 다 불러왔는지 */
  ready: boolean;
  brands: string[];
  alarmDays: AlarmDays;
  feedToken: string | null;
  busy: boolean;
  error: string | null;
  isFollowing: (brandId: string) => boolean;
  toggleBrand: (brandId: string) => Promise<void>;
  setAlarmDays: (n: AlarmDays) => Promise<void>;
  /** 주소가 새어 나갔을 때: 새 토큰 발급, 예전 주소는 바로 끊김 */
  resetFeedToken: () => Promise<void>;
}

const EMPTY: UserDoc = { brands: [], alarmDays: 1, feedToken: null };

const Ctx = createContext<SubscriptionValue | null>(null);

export function SubscriptionProvider({ children }: { children: React.ReactNode }) {
  const { user, loading: authLoading } = useAuth();
  // 어느 사용자의 문서인지 같이 저장 → 로그아웃·계정 전환 시 이전 값이 보이지 않음
  const [snap, setSnap] = useState<{ uid: string; data: UserDoc } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const app = firebaseApp();
    if (!app || !user) return;
    let off: (() => void) | undefined;
    let cancelled = false;
    const fail = (err: unknown) => {
      console.warn("[subscription] 구독 정보 읽기 실패:", err);
      setSnap({ uid: user.uid, data: EMPTY });
      setError("구독 정보를 불러오지 못했어요.");
    };
    loadFirestore()
      .then(({ doc, getFirestore, onSnapshot }) => {
        if (cancelled) return;
        off = onSnapshot(
          doc(getFirestore(app), "users", user.uid),
          (d) => {
            const raw = d.data() ?? {};
            setSnap({
              uid: user.uid,
              data: {
                brands: Array.isArray(raw.brands) ? raw.brands.filter((b: unknown): b is string => typeof b === "string") : [],
                alarmDays: toAlarmDays(raw.alarmDays),
                feedToken: typeof raw.feedToken === "string" ? raw.feedToken : null,
              },
            });
          },
          fail,
        );
      })
      .catch(fail);
    return () => {
      cancelled = true;
      off?.();
    };
  }, [user]);

  const current = user && snap?.uid === user.uid ? snap.data : null;

  /** users/{uid}와 feeds/{token}을 한 번에 저장. 토큰이 없으면 처음 구독할 때 만든다. */
  const save = useCallback(
    async (next: Pick<UserDoc, "brands" | "alarmDays">, rotate = false) => {
      const app = firebaseApp();
      if (!app || !user || !current) return;
      setBusy(true);
      setError(null);
      try {
        const { doc, getFirestore, serverTimestamp, writeBatch } = await loadFirestore();
        const db = getFirestore(app);
        const old = current.feedToken;
        const token = !old || rotate ? newFeedToken() : old;
        const batch = writeBatch(db);
        batch.set(doc(db, "users", user.uid), { brands: next.brands, alarmDays: next.alarmDays, feedToken: token }, { merge: true });
        batch.set(doc(db, "feeds", token), { uid: user.uid, brands: next.brands, alarmDays: next.alarmDays, updatedAt: serverTimestamp() });
        if (old && old !== token) batch.delete(doc(db, "feeds", old));
        await batch.commit();
      } catch (err) {
        console.warn("[subscription] 저장 실패:", err);
        setError("저장하지 못했어요. 잠시 후 다시 시도해 주세요.");
      } finally {
        setBusy(false);
      }
    },
    [user, current],
  );

  const value = useMemo<SubscriptionValue>(() => {
    const data = current ?? EMPTY;
    return {
      user,
      authLoading,
      ready: current !== null,
      ...data,
      busy,
      error,
      isFollowing: (id) => data.brands.includes(id),
      toggleBrand: (id) =>
        save({ ...data, brands: data.brands.includes(id) ? data.brands.filter((b) => b !== id) : [...data.brands, id] }),
      setAlarmDays: (n) => save({ ...data, alarmDays: n }),
      resetFeedToken: () => save(data, true),
    };
  }, [user, authLoading, current, busy, error, save]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useSubscription(): SubscriptionValue {
  const v = useContext(Ctx);
  if (!v) throw new Error("SubscriptionProvider 안에서만 사용할 수 있어요");
  return v;
}
