import "server-only";

import { NextResponse, type NextRequest } from "next/server";
import { STATE_COOKIE, STATE_COOKIE_PATH, type FlowResult } from "./kakao-oauth";

/** FlowResult → 302 응답. 캐시 금지, 쿠키 설정/삭제 */
export function toRedirect(req: NextRequest, result: FlowResult, secure: boolean): NextResponse {
  const res = NextResponse.redirect(new URL(result.location, req.nextUrl.origin), 302);
  res.headers.set("Cache-Control", "no-store, max-age=0");
  if (result.setCookie) res.cookies.set(result.setCookie);
  else if (result.clearCookie) {
    res.cookies.set({ name: STATE_COOKIE, value: "", httpOnly: true, secure, sameSite: "lax", path: STATE_COOKIE_PATH, maxAge: 0 });
  }
  return res;
}

/** 운영에서는 Secure 쿠키 (로컬 http://localhost 개발은 예외) */
export const secureCookies = () => process.env.NODE_ENV === "production";
