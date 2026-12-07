import type { NextConfig } from "next";

/**
 * 모든 응답에 붙이는 보안 헤더.
 * - CSP는 일부러 넣지 않았다: Firebase 로그인(Google 팝업·리디렉트)이 firebaseapp.com / apis.google.com
 *   스크립트와 iframe을 쓰고, 테마 스크립트가 인라인이라 엄격한 CSP는 로그인을 깨뜨리기 쉽다.
 *   넣고 싶으면 먼저 Content-Security-Policy-Report-Only 로 위반만 기록해 보고 확정할 것.
 * - Cross-Origin-Opener-Policy도 넣지 않는다: same-origin이면 Google 로그인 팝업이 창과 통신하지 못한다.
 * - X-Frame-Options는 "이 사이트를 남이 iframe에 넣는 것"만 막는다. 이 사이트가 Firebase 인증용
 *   iframe을 여는 것과는 무관하다.
 */
const securityHeaders = [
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
