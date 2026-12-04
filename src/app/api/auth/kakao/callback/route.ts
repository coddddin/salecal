import type { NextRequest } from "next/server";
import { firebaseAuthAdmin } from "@/lib/server/firebase-admin";
import { STATE_COOKIE, finishKakaoLogin, readKakaoEnv } from "@/lib/server/kakao-oauth";
import { secureCookies, toRedirect } from "@/lib/server/kakao-response";

/**
 * GET /api/auth/kakao/callback?code&state
 * state 확인 → 카카오 토큰 교환 → 사용자 정보 → Firebase 사용자 갱신 → 커스텀 토큰을
 * /auth/kakao#token=… (URL 조각: 서버 로그·Referer 에 남지 않음) 으로 넘긴다.
 */
export async function GET(req: NextRequest) {
  const secure = secureCookies();
  const result = await finishKakaoLogin({
    requestUrl: req.url,
    cookieValue: req.cookies.get(STATE_COOKIE)?.value,
    env: readKakaoEnv(),
    getAdmin: firebaseAuthAdmin,
  });
  return toRedirect(req, result, secure);
}
