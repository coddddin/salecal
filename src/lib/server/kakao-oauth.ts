/**
 * 카카오 로그인(OAuth 2.0) 흐름의 핵심 로직.
 *
 * 라우트(src/app/api/auth/kakao/…/route.ts)는 요청·응답만 다루고, 판단은 모두 여기서 한다.
 * 환경변수·fetch·firebase-admin을 인자로 받아서 테스트(crawler/test/kakao-auth.test.ts)에서 가짜로 바꿀 수 있다.
 * 그래서 이 파일은 "server-only"를 import하지 않는다 (node:test 에서 불러와야 함).
 * 비밀값은 이 파일에 직접 없고 인자로만 들어오며, firebase-admin 초기화는 ./firebase-admin.ts(server-only)가 맡는다.
 */
import { randomBytes, timingSafeEqual } from "node:crypto";
import { safeReturnTo, withLoginParam } from "../return-to";

export const KAKAO_AUTHORIZE_URL = "https://kauth.kakao.com/oauth/authorize";
export const KAKAO_TOKEN_URL = "https://kauth.kakao.com/oauth/token";
export const KAKAO_ME_URL = "https://kapi.kakao.com/v2/user/me";

export const STATE_COOKIE = "kakao_oauth";
/** 쿠키는 콜백 경로에만 보낸다 */
export const STATE_COOKIE_PATH = "/api/auth/kakao";
export const STATE_COOKIE_MAX_AGE = 10 * 60; // 10분

export const CALLBACK_PATH = "/api/auth/kakao/callback";
export const CLIENT_PAGE_PATH = "/auth/kakao";

const FETCH_TIMEOUT_MS = 10_000;

export interface KakaoEnv {
  restApiKey?: string;
  clientSecret?: string;
  /** FIREBASE_SERVICE_ACCOUNT 가 있는지 (값 자체는 여기서 다루지 않음) */
  hasServiceAccount: boolean;
}

/** 환경변수에서 앞뒤 공백·따옴표·보이지 않는 문자 제거 (src/lib/firebase.ts 의 cleanEnv 와 같은 규칙) */
function clean(v: string | undefined): string | undefined {
  if (!v) return undefined;
  const cleaned = v.replace(/[^\x21-\x7E]/g, "").replace(/^["']|["']$/g, "");
  return cleaned || undefined;
}

export function readKakaoEnv(env: Record<string, string | undefined> = process.env): KakaoEnv {
  return {
    restApiKey: clean(env.KAKAO_REST_API_KEY),
    clientSecret: clean(env.KAKAO_CLIENT_SECRET),
    hasServiceAccount: Boolean(env.FIREBASE_SERVICE_ACCOUNT?.trim()),
  };
}

export const kakaoConfigured = (env: KakaoEnv) => Boolean(env.restApiKey && env.hasServiceAccount);

export interface CookieToSet {
  name: string;
  value: string;
  httpOnly: true;
  secure: boolean;
  sameSite: "lax";
  path: string;
  maxAge: number;
}

export interface FlowResult {
  /** 같은 사이트 안이면 경로("/..."), 카카오로 보낼 때는 절대 주소 */
  location: string;
  /** 설정할 상태 쿠키 (없으면 설정하지 않음) */
  setCookie?: CookieToSet;
  /** 상태 쿠키를 지워야 하는지 */
  clearCookie?: boolean;
}

const encodeCookie = (state: string, returnTo: string) => `${state}.${Buffer.from(returnTo, "utf8").toString("base64url")}`;

function decodeCookie(raw: string | undefined): { state: string; returnTo: string } | null {
  if (!raw) return null;
  const dot = raw.indexOf(".");
  if (dot <= 0) return null;
  const state = raw.slice(0, dot);
  let returnTo: string;
  try {
    returnTo = Buffer.from(raw.slice(dot + 1), "base64url").toString("utf8");
  } catch {
    return null;
  }
  return { state, returnTo: safeReturnTo(returnTo) };
}

/** 길이가 달라도 바로 false, 같으면 상수 시간 비교 */
export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a, "utf8");
  const bb = Buffer.from(b, "utf8");
  if (ab.length !== bb.length || ab.length === 0) return false;
  return timingSafeEqual(ab, bb);
}

export const newState = () => randomBytes(32).toString("base64url");

/** GET /api/auth/kakao/start?returnTo=/path */
export function startKakaoLogin(opts: {
  requestUrl: string;
  env: KakaoEnv;
  secure: boolean;
  makeState?: () => string;
}): FlowResult {
  const url = new URL(opts.requestUrl);
  const returnTo = safeReturnTo(url.searchParams.get("returnTo"));
  if (!kakaoConfigured(opts.env)) return { location: withLoginParam(returnTo, "unavailable") };

  const state = (opts.makeState ?? newState)();
  const authorize = new URL(KAKAO_AUTHORIZE_URL);
  authorize.searchParams.set("client_id", opts.env.restApiKey!);
  authorize.searchParams.set("redirect_uri", url.origin + CALLBACK_PATH);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("state", state);

  return {
    location: authorize.toString(),
    setCookie: {
      name: STATE_COOKIE,
      value: encodeCookie(state, returnTo),
      httpOnly: true,
      secure: opts.secure,
      sameSite: "lax",
      path: STATE_COOKIE_PATH,
      maxAge: STATE_COOKIE_MAX_AGE,
    },
  };
}

export interface KakaoProfile {
  id: string;
  nickname?: string;
  photoURL?: string;
}

/** firebase-admin 중 필요한 부분만 (테스트에서 가짜로 대체) */
export interface AuthAdmin {
  upsertUser(user: { uid: string; displayName: string | null; photoURL: string | null }): Promise<void>;
  createCustomToken(uid: string, claims: Record<string, unknown>): Promise<string>;
}

type Fetch = typeof fetch;

/** 카카오 응답 본문은 사용자에게도, 로그에도 그대로 남기지 않는다 (상태 코드·오류 코드만) */
class KakaoError extends Error {}

async function readJson(res: Response, what: string): Promise<Record<string, unknown>> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    // 본문이 JSON이 아님
  }
  if (!res.ok || !body || typeof body !== "object") {
    const code = body && typeof body === "object" && "error" in body ? String((body as { error: unknown }).error).slice(0, 40) : "";
    throw new KakaoError(`${what} 실패 (HTTP ${res.status}${code ? `, ${code}` : ""})`);
  }
  return body as Record<string, unknown>;
}

async function exchangeCode(fetchFn: Fetch, env: KakaoEnv, redirectUri: string, code: string): Promise<string> {
  const form = new URLSearchParams({
    grant_type: "authorization_code",
    client_id: env.restApiKey!,
    redirect_uri: redirectUri,
    code,
  });
  if (env.clientSecret) form.set("client_secret", env.clientSecret);
  const res = await fetchFn(KAKAO_TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    body: form.toString(),
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const json = await readJson(res, "토큰 교환");
  if (typeof json.access_token !== "string" || !json.access_token) throw new KakaoError("토큰 교환 응답에 access_token 없음");
  return json.access_token;
}

/** 카카오 프로필 이미지는 http:// 로 오는 경우가 있어 https 로 올린다. https 가 아니면 버린다. */
function normalizePhoto(v: unknown): string | undefined {
  if (typeof v !== "string" || !v) return undefined;
  const s = v.replace(/^http:\/\//i, "https://");
  try {
    const u = new URL(s);
    return u.protocol === "https:" && s.length <= 1024 ? u.toString() : undefined;
  } catch {
    return undefined;
  }
}

export async function fetchKakaoProfile(fetchFn: Fetch, accessToken: string): Promise<KakaoProfile> {
  const res = await fetchFn(KAKAO_ME_URL, {
    headers: { Authorization: `Bearer ${accessToken}`, "Content-Type": "application/x-www-form-urlencoded;charset=utf-8" },
    cache: "no-store",
    signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
  });
  const json = await readJson(res, "사용자 정보 조회");
  const id = json.id;
  if (!(typeof id === "number" && Number.isSafeInteger(id) && id > 0) && !(typeof id === "string" && /^\d{1,20}$/.test(id))) {
    throw new KakaoError("사용자 정보에 id 없음");
  }
  const account = (json.kakao_account ?? {}) as { profile?: { nickname?: unknown; profile_image_url?: unknown; is_default_image?: unknown } };
  const props = (json.properties ?? {}) as { nickname?: unknown; profile_image?: unknown };
  const nickRaw = account.profile?.nickname ?? props.nickname;
  const nickname = typeof nickRaw === "string" && nickRaw.trim() ? nickRaw.trim().slice(0, 64) : undefined;
  const photoURL = account.profile?.is_default_image === true ? undefined : normalizePhoto(account.profile?.profile_image_url ?? props.profile_image);
  return { id: String(id), nickname, photoURL };
}

/** firebase-admin·네트워크 오류는 코드와 짧은 메시지만 (응답 본문·토큰은 들어가지 않음) */
function describeError(err: unknown): string {
  if (!(err instanceof Error)) return "unknown";
  const code = (err as { code?: unknown }).code;
  return `${typeof code === "string" ? code : err.name}: ${err.message.slice(0, 160)}`;
}

export const kakaoUid = (id: string) => `kakao:${id}`;

/** GET /api/auth/kakao/callback?code&state (또는 ?error=…&state) */
export async function finishKakaoLogin(opts: {
  requestUrl: string;
  cookieValue: string | undefined;
  env: KakaoEnv;
  fetch?: Fetch;
  /** 필요할 때만 만든다 (환경변수 없으면 호출하지 않음) */
  getAdmin: () => AuthAdmin;
  log?: (msg: string) => void;
}): Promise<FlowResult> {
  const log = opts.log ?? ((m: string) => console.warn(`[kakao-login] ${m}`));
  const url = new URL(opts.requestUrl);
  const saved = decodeCookie(opts.cookieValue);
  const state = url.searchParams.get("state") ?? "";

  // 쿠키는 결과와 상관없이 한 번 쓰고 지운다 (재사용 방지)
  if (!saved || !safeEqual(saved.state, state)) {
    log(saved ? "state 불일치" : "state 쿠키 없음 (만료되었거나 다른 브라우저)");
    return { location: withLoginParam(saved?.returnTo ?? "/", "failed"), clearCookie: true };
  }
  const returnTo = saved.returnTo;

  const providerError = url.searchParams.get("error");
  if (providerError) {
    // access_denied: 사용자가 동의 화면에서 취소
    if (providerError !== "access_denied") log(`카카오 오류 응답: ${providerError.slice(0, 40)}`);
    return { location: withLoginParam(returnTo, providerError === "access_denied" ? "cancelled" : "failed"), clearCookie: true };
  }

  if (!kakaoConfigured(opts.env)) return { location: withLoginParam(returnTo, "unavailable"), clearCookie: true };

  const code = url.searchParams.get("code");
  if (!code || code.length > 512) {
    log("code 없음");
    return { location: withLoginParam(returnTo, "failed"), clearCookie: true };
  }

  try {
    const fetchFn = opts.fetch ?? fetch;
    const accessToken = await exchangeCode(fetchFn, opts.env, url.origin + CALLBACK_PATH, code);
    const profile = await fetchKakaoProfile(fetchFn, accessToken);
    const uid = kakaoUid(profile.id);
    const admin = opts.getAdmin();
    await admin.upsertUser({ uid, displayName: profile.nickname ?? null, photoURL: profile.photoURL ?? null });
    const token = await admin.createCustomToken(uid, { provider: "kakao" });
    const fragment = new URLSearchParams({ token, returnTo });
    return { location: `${CLIENT_PAGE_PATH}#${fragment.toString()}`, clearCookie: true };
  } catch (err) {
    // 원인만 서버 로그에 (토큰·응답 본문은 남기지 않음), 사용자에게는 일반 메시지
    log(err instanceof KakaoError ? err.message : `처리 실패: ${describeError(err)}`);
    return { location: withLoginParam(returnTo, "failed"), clearCookie: true };
  }
}
