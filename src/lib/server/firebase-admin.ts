import "server-only";

import { cert, getApps, initializeApp, type App } from "firebase-admin/app";
import { getAuth } from "firebase-admin/auth";
import type { AuthAdmin } from "./kakao-oauth";

/**
 * 웹 서버용 firebase-admin.
 * 서비스 계정 JSON(환경변수 FIREBASE_SERVICE_ACCOUNT, 수집기와 같은 값)으로 처음 쓸 때 한 번만 초기화한다.
 * - 빌드할 때는 호출되지 않으므로 환경변수가 없어도 빌드는 된다.
 * - 이 키는 절대 NEXT_PUBLIC_ 으로 노출하지 말 것 (이 파일은 "server-only" 라 클라이언트에서 import 하면 빌드 오류).
 */
const APP_NAME = "salecal-web";

function adminApp(): App {
  const existing = getApps().find((a) => a.name === APP_NAME);
  if (existing) return existing;
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw?.trim()) throw new Error("FIREBASE_SERVICE_ACCOUNT 환경변수가 없습니다");
  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(raw.trim());
  } catch {
    // 값 내용은 오류 메시지에 넣지 않는다 (비밀키가 로그에 남지 않게)
    throw new Error("FIREBASE_SERVICE_ACCOUNT 값이 올바른 JSON이 아닙니다");
  }
  return initializeApp({ credential: cert(parsed) }, APP_NAME);
}

const isUserNotFound = (err: unknown) => (err as { code?: unknown })?.code === "auth/user-not-found";

/**
 * 로그인 때마다 Auth 사용자 정보를 맞춘다.
 * 바뀐 게 없으면 쓰지 않으므로 대부분의 로그인은 읽기 1회로 끝난다. 카카오 토큰은 어디에도 저장하지 않는다.
 */
export function firebaseAuthAdmin(): AuthAdmin {
  const auth = getAuth(adminApp());
  return {
    async upsertUser({ uid, displayName, photoURL }) {
      try {
        const current = await auth.getUser(uid);
        if ((current.displayName ?? null) === displayName && (current.photoURL ?? null) === photoURL) return;
        await auth.updateUser(uid, { displayName, photoURL });
      } catch (err) {
        if (!isUserNotFound(err)) throw err;
        try {
          await auth.createUser({ uid, ...(displayName ? { displayName } : {}), ...(photoURL ? { photoURL } : {}) });
        } catch (createErr) {
          // 같은 사람이 동시에 두 번 로그인한 경우: 이미 만들어졌으면 그대로 진행
          if ((createErr as { code?: unknown })?.code !== "auth/uid-already-exists") throw createErr;
        }
      }
    },
    createCustomToken: (uid, claims) => auth.createCustomToken(uid, claims),
  };
}
