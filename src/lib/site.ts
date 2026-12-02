/**
 * 사이트 기본 주소 (끝에 / 없음). metadataBase, robots, sitemap에서 쓴다.
 * 우선순위: NEXT_PUBLIC_SITE_URL → Vercel 운영 도메인 → Vercel 배포별 주소 → 로컬 개발 주소
 * (VERCEL_* 값은 Vercel이 빌드·실행 시 자동으로 넣어 준다. 앞에 https:// 가 없다.)
 */
function resolveSiteUrl(): string {
  const candidates = [process.env.NEXT_PUBLIC_SITE_URL, process.env.VERCEL_PROJECT_PRODUCTION_URL, process.env.VERCEL_URL];
  for (const raw of candidates) {
    const v = raw?.trim().replace(/^["']|["']$/g, "");
    if (!v) continue;
    try {
      return new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`).origin;
    } catch {
      // 잘못된 값이면 다음 후보로
    }
  }
  return "http://localhost:3000";
}

export const SITE_URL = resolveSiteUrl();
export const SITE_NAME = "세일캘린더";
export const SITE_DESCRIPTION =
  "올리브영·무신사·쿠팡·스팀 등 주요 쇼핑몰 세일 일정을 한 달력에서 확인하세요. 확정·예상 일정과 출처 링크, 캘린더 구독까지.";
