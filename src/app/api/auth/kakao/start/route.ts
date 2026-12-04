import type { NextRequest } from "next/server";
import { readKakaoEnv, startKakaoLogin } from "@/lib/server/kakao-oauth";
import { secureCookies, toRedirect } from "@/lib/server/kakao-response";

/**
 * GET /api/auth/kakao/start?returnTo=/path
 * state 를 만들어 HttpOnly 쿠키(10분)에 넣고 카카오 동의 화면으로 보낸다.
 * 설정이 없으면 returnTo?login=unavailable 로 되돌린다.
 * (요청 주소를 읽으므로 항상 요청 시점에 실행되고 캐시되지 않는다)
 */
export async function GET(req: NextRequest) {
  const secure = secureCookies();
  return toRedirect(req, startKakaoLogin({ requestUrl: req.url, env: readKakaoEnv(), secure }), secure);
}
