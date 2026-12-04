/**
 * 로그인 후 돌아갈 주소(returnTo) 검사. 서버(카카오 로그인 라우트)와 브라우저(/auth/kakao)가 함께 쓴다.
 *
 * 같은 사이트 안의 상대 경로("/"로 시작, "//"·"/\"로 시작하지 않음)만 허용해 오픈 리디렉트를 막는다.
 * 브라우저는 "\"를 "/"로, 탭·줄바꿈은 지워서 해석하므로 그런 문자가 섞인 값도 거부한다.
 * 이상한 값이면 항상 "/" 로 돌린다.
 */
const BASE = "http://returnto.invalid";
const MAX_LENGTH = 512;
/** 로그인 처리용 경로로 되돌아가면 무한 반복될 수 있어 제외 */
const BLOCKED_PREFIXES = ["/api/", "/auth/"];

export function safeReturnTo(raw: string | null | undefined): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > MAX_LENGTH) return "/";
  if (!raw.startsWith("/") || raw.startsWith("//") || raw.startsWith("/\\")) return "/";
  // 제어문자·공백·역슬래시는 거부 (브라우저가 지우거나 "/"로 바꿔 "//evil.com"이 될 수 있음)
  if (/[\u0000- \u007F\\]/.test(raw)) return "/";
  let url: URL;
  try {
    url = new URL(raw, BASE);
  } catch {
    return "/";
  }
  if (url.origin !== BASE) return "/";
  const path = url.pathname + url.search + url.hash;
  if (BLOCKED_PREFIXES.some((p) => url.pathname.startsWith(p))) return "/";
  return path.startsWith("/") && !path.startsWith("//") ? path : "/";
}

export type LoginNotice = "cancelled" | "unavailable" | "failed";

/** returnTo 에 ?login=… 을 붙인다 (기존 쿼리·해시는 유지) */
export function withLoginParam(returnTo: string, notice: LoginNotice): string {
  const url = new URL(safeReturnTo(returnTo), BASE);
  url.searchParams.set("login", notice);
  return url.pathname + url.search + url.hash;
}
