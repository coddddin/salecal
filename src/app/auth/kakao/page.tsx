import type { Metadata } from "next";
import { KakaoAuthClient } from "./kakao-auth-client";

export const metadata: Metadata = {
  title: "카카오 로그인",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

/** 카카오 로그인 마지막 단계: 서버가 URL 조각(#token=…)으로 넘긴 커스텀 토큰으로 Firebase에 로그인 */
export default function KakaoAuthPage() {
  return <KakaoAuthClient />;
}
