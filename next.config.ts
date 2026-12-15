import type { NextConfig } from "next";

/**
 * 모든 응답에 붙이는 보안 헤더.
 * - CSP는 아직 강제하지 않는다: Firebase 로그인(Google 팝업·리디렉트)이 firebaseapp.com / apis.google.com
 *   스크립트와 iframe을 쓰고, 테마 스크립트가 인라인이라 엄격한 CSP는 로그인을 깨뜨리기 쉽다.
 *   그래서 Content-Security-Policy-Report-Only 로 위반만 브라우저 콘솔에 남긴다.
 *   한동안 위반이 없는지 확인한 뒤에야 강제 헤더(Content-Security-Policy)로 바꾼다.
 *   위반 보고를 받는 서버 주소는 아직 없어서, 지금은 콘솔 확인용이다.
 * - Cross-Origin-Opener-Policy도 넣지 않는다: same-origin이면 Google 로그인 팝업이 창과 통신하지 못한다.
 * - X-Frame-Options는 "이 사이트를 남이 iframe에 넣는 것"만 막는다. 이 사이트가 Firebase 인증용
 *   iframe을 여는 것과는 무관하다.
 */
/**
 * Report-Only CSP. 차단하지 않고 위반만 콘솔에 남기므로 로그인이 깨지지 않는다.
 * 허용 목록은 실제 사용처 기준: Firebase 인증·Firestore, Google 로그인, 카카오 로그인 이동,
 * Vercel Analytics(/_vercel/insights, 같은 출처), 인라인 테마 스크립트와 스타일.
 */
const cspReportOnly = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://apis.google.com https://www.gstatic.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "connect-src 'self' https://*.googleapis.com https://*.firebaseio.com wss://*.firebaseio.com https://*.firebaseapp.com",
  "frame-src https://*.firebaseapp.com https://accounts.google.com",
  "worker-src 'self' blob:",
  "manifest-src 'self'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com https://kauth.kakao.com",
  "object-src 'none'",
  "frame-ancestors 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy-Report-Only", value: cspReportOnly },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()" },
];

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  poweredByHeader: false,
  // 일정 공유 카드(app/e/[id]/opengraph-image)가 읽는 한글 폰트를 서버 번들에 포함
  outputFileTracingIncludes: {
    "/e/[id]/opengraph-image": ["./node_modules/pretendard/dist/web/static/woff/Pretendard-{Medium,ExtraBold}.woff"],
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // 서비스 워커는 항상 새로 받아야 업데이트가 바로 적용된다
      {
        source: "/sw.js",
        headers: [
          { key: "Content-Type", value: "application/javascript; charset=utf-8" },
          { key: "Cache-Control", value: "no-cache, no-store, must-revalidate" },
          { key: "Content-Security-Policy", value: "default-src 'self'; script-src 'self'" },
        ],
      },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
