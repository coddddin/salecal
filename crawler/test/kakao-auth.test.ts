import assert from "node:assert/strict";
import { test } from "node:test";
import { safeReturnTo, withLoginParam } from "../../src/lib/return-to";
import {
  CALLBACK_PATH,
  KAKAO_ME_URL,
  KAKAO_TOKEN_URL,
  STATE_COOKIE,
  finishKakaoLogin,
  readKakaoEnv,
  safeEqual,
  startKakaoLogin,
  type AuthAdmin,
  type KakaoEnv,
} from "../../src/lib/server/kakao-oauth";

const ORIGIN = "https://salecal.example";
const ENV: KakaoEnv = { restApiKey: "rest-key", clientSecret: "client-secret", hasServiceAccount: true };
const silent = () => {};

test("safeReturnTo: 같은 사이트 상대 경로만 허용", () => {
  const table: [unknown, string][] = [
    [undefined, "/"],
    [null, "/"],
    ["", "/"],
    ["/", "/"],
    ["/admin", "/admin"],
    ["/?view=list&brand=steam", "/?view=list&brand=steam"],
    ["/a/b#x", "/a/b#x"],
    ["//evil.com", "/"],
    ["//evil.com/path", "/"],
    ["/\\evil.com", "/"],
    ["/\\/evil.com", "/"],
    ["\\\\evil.com", "/"],
    ["/\t/evil.com", "/"],
    ["/\n/evil.com", "/"],
    ["/ /evil.com", "/"],
    ["https://evil.com", "/"],
    ["http:/evil.com", "/"],
    ["javascript:alert(1)", "/"],
    ["evil.com", "/"],
    ["/api/auth/kakao/start", "/"],
    ["/auth/kakao", "/"],
    ["/" + "a".repeat(600), "/"],
    ["/%2F%2Fevil.com", "/%2F%2Fevil.com"], // 인코딩된 슬래시는 경로 문자일 뿐 (같은 사이트)
  ];
  for (const [input, expected] of table) {
    assert.equal(safeReturnTo(input as string), expected, `입력: ${JSON.stringify(input)}`);
  }
});

test("withLoginParam: 기존 쿼리 유지하고 login 추가", () => {
  assert.equal(withLoginParam("/", "cancelled"), "/?login=cancelled");
  assert.equal(withLoginParam("/?view=list", "failed"), "/?view=list&login=failed");
  assert.equal(withLoginParam("//evil.com", "unavailable"), "/?login=unavailable");
});

test("safeEqual: 같은 값만 true", () => {
  assert.equal(safeEqual("abc", "abc"), true);
  assert.equal(safeEqual("abc", "abd"), false);
  assert.equal(safeEqual("abc", "abcd"), false);
  assert.equal(safeEqual("", ""), false);
});

test("readKakaoEnv: 공백·따옴표 정리, 서비스 계정은 존재 여부만", () => {
  const env = readKakaoEnv({ KAKAO_REST_API_KEY: ' "abc"\r\n', FIREBASE_SERVICE_ACCOUNT: "{}" });
  assert.deepEqual(env, { restApiKey: "abc", clientSecret: undefined, hasServiceAccount: true });
  assert.equal(readKakaoEnv({}).hasServiceAccount, false);
});

test("start: 환경변수가 없으면 returnTo?login=unavailable", () => {
  for (const env of [
    { hasServiceAccount: true },
    { restApiKey: "k", hasServiceAccount: false },
  ] as KakaoEnv[]) {
    const r = startKakaoLogin({ requestUrl: `${ORIGIN}/api/auth/kakao/start?returnTo=/admin`, env, secure: true });
    assert.equal(r.location, "/admin?login=unavailable");
    assert.equal(r.setCookie, undefined);
  }
});

test("start: 카카오 동의 화면으로 보내고 state 쿠키 설정", () => {
  const r = startKakaoLogin({
    requestUrl: `${ORIGIN}/api/auth/kakao/start?returnTo=${encodeURIComponent("/?view=list")}`,
    env: ENV,
    secure: true,
    makeState: () => "STATE123",
  });
  const u = new URL(r.location);
  assert.equal(u.origin + u.pathname, "https://kauth.kakao.com/oauth/authorize");
  assert.equal(u.searchParams.get("client_id"), "rest-key");
  assert.equal(u.searchParams.get("redirect_uri"), ORIGIN + CALLBACK_PATH);
  assert.equal(u.searchParams.get("response_type"), "code");
  assert.equal(u.searchParams.get("state"), "STATE123");
  assert.equal(r.location.includes("client-secret"), false, "client secret 은 브라우저로 보내지 않음");
  const c = r.setCookie!;
  assert.equal(c.name, STATE_COOKIE);
  assert.equal(c.httpOnly, true);
  assert.equal(c.secure, true);
  assert.equal(c.sameSite, "lax");
  assert.equal(c.maxAge, 600);
  assert.ok(c.value.startsWith("STATE123."));
});

test("start: 기본 state 는 매번 다른 무작위 값", () => {
  const a = startKakaoLogin({ requestUrl: `${ORIGIN}/api/auth/kakao/start`, env: ENV, secure: false });
  const b = startKakaoLogin({ requestUrl: `${ORIGIN}/api/auth/kakao/start`, env: ENV, secure: false });
  const sa = new URL(a.location).searchParams.get("state")!;
  assert.ok(sa.length >= 40);
  assert.notEqual(sa, new URL(b.location).searchParams.get("state"));
  assert.equal(a.setCookie!.secure, false);
});

/** start 로 쿠키를 만든 뒤 콜백 URL 을 돌려주는 도우미 */
function begin(returnTo = "/?view=list") {
  const r = startKakaoLogin({
    requestUrl: `${ORIGIN}/api/auth/kakao/start?returnTo=${encodeURIComponent(returnTo)}`,
    env: ENV,
    secure: true,
    makeState: () => "S".repeat(43),
  });
  return { cookie: r.setCookie!.value, state: "S".repeat(43) };
}

function fakeAdmin() {
  const calls: { upsert: unknown[]; token: [string, Record<string, unknown>][] } = { upsert: [], token: [] };
  const admin: AuthAdmin = {
    async upsertUser(u) {
      calls.upsert.push(u);
    },
    async createCustomToken(uid, claims) {
      calls.token.push([uid, claims]);
      return "CUSTOM.TOKEN";
    },
  };
  return { admin, calls };
}

const noAdmin = () => {
  throw new Error("admin 을 쓰면 안 됨");
};
const noFetch = (async () => {
  throw new Error("fetch 를 쓰면 안 됨");
}) as typeof fetch;

test("callback: state 불일치 → login=failed, 쿠키 삭제, 카카오 호출 없음", async () => {
  const { cookie } = begin();
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=abc&state=WRONG`,
    cookieValue: cookie,
    env: ENV,
    fetch: noFetch,
    getAdmin: noAdmin,
    log: silent,
  });
  assert.equal(r.location, "/?view=list&login=failed");
  assert.equal(r.clearCookie, true);
});

test("callback: 쿠키 없음 → login=failed", async () => {
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=abc&state=x`,
    cookieValue: undefined,
    env: ENV,
    fetch: noFetch,
    getAdmin: noAdmin,
    log: silent,
  });
  assert.equal(r.location, "/?login=failed");
});

test("callback: 사용자가 취소(error=access_denied) → returnTo?login=cancelled", async () => {
  const { cookie, state } = begin("/admin");
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?error=access_denied&error_description=User%20denied&state=${state}`,
    cookieValue: cookie,
    env: ENV,
    fetch: noFetch,
    getAdmin: noAdmin,
    log: silent,
  });
  assert.equal(r.location, "/admin?login=cancelled");
  assert.equal(r.clearCookie, true);
});

test("callback: 설정이 빠졌으면 login=unavailable", async () => {
  const { cookie, state } = begin("/");
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=abc&state=${state}`,
    cookieValue: cookie,
    env: { restApiKey: "rest-key", hasServiceAccount: false },
    fetch: noFetch,
    getAdmin: noAdmin,
    log: silent,
  });
  assert.equal(r.location, "/?login=unavailable");
});

test("callback: 토큰 교환 + 프로필 → createCustomToken(kakao:<id>) 후 /auth/kakao#token", async () => {
  const { cookie, state } = begin("/?view=list");
  const requests: { url: string; init?: RequestInit }[] = [];
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    requests.push({ url, init });
    if (url === KAKAO_TOKEN_URL) return Response.json({ access_token: "KAKAO-ACCESS", token_type: "bearer" });
    if (url === KAKAO_ME_URL) {
      return Response.json({
        id: 1234567890,
        kakao_account: { profile: { nickname: " 세일러 ", profile_image_url: "http://k.kakaocdn.net/dn/abc/img.jpg", is_default_image: false } },
      });
    }
    return new Response("not found", { status: 404 });
  }) as typeof fetch;
  const { admin, calls } = fakeAdmin();

  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=AUTH-CODE&state=${state}`,
    cookieValue: cookie,
    env: ENV,
    fetch: fakeFetch,
    getAdmin: () => admin,
    log: silent,
  });

  // 토큰 교환 요청 내용
  const tokenReq = requests[0];
  assert.equal(tokenReq.url, KAKAO_TOKEN_URL);
  assert.equal(tokenReq.init?.method, "POST");
  const form = new URLSearchParams(String(tokenReq.init?.body));
  assert.equal(form.get("grant_type"), "authorization_code");
  assert.equal(form.get("client_id"), "rest-key");
  assert.equal(form.get("redirect_uri"), ORIGIN + CALLBACK_PATH);
  assert.equal(form.get("code"), "AUTH-CODE");
  assert.equal(form.get("client_secret"), "client-secret");
  // 프로필 요청
  assert.equal(requests[1].url, KAKAO_ME_URL);
  assert.equal(new Headers(requests[1].init?.headers).get("authorization"), "Bearer KAKAO-ACCESS");

  assert.deepEqual(calls.upsert, [{ uid: "kakao:1234567890", displayName: "세일러", photoURL: "https://k.kakaocdn.net/dn/abc/img.jpg" }]);
  assert.deepEqual(calls.token, [["kakao:1234567890", { provider: "kakao" }]]);

  assert.ok(r.location.startsWith("/auth/kakao#"), r.location);
  assert.equal(r.location.includes("?"), false, "토큰은 쿼리가 아니라 URL 조각(#)에만");
  const frag = new URLSearchParams(r.location.split("#")[1]);
  assert.equal(frag.get("token"), "CUSTOM.TOKEN");
  assert.equal(frag.get("returnTo"), "/?view=list");
  assert.equal(r.clearCookie, true);
});

test("callback: client secret 이 없으면 보내지 않음, 기본 프로필 이미지는 저장 안 함", async () => {
  const { cookie, state } = begin("/");
  let form: URLSearchParams | null = null;
  const fakeFetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input) === KAKAO_TOKEN_URL) {
      form = new URLSearchParams(String(init?.body));
      return Response.json({ access_token: "A" });
    }
    return Response.json({ id: 42, kakao_account: { profile: { nickname: "a", profile_image_url: "https://x/y.jpg", is_default_image: true } } });
  }) as typeof fetch;
  const { admin, calls } = fakeAdmin();
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=c&state=${state}`,
    cookieValue: cookie,
    env: { restApiKey: "rest-key", hasServiceAccount: true },
    fetch: fakeFetch,
    getAdmin: () => admin,
    log: silent,
  });
  assert.equal(form!.has("client_secret"), false);
  assert.deepEqual(calls.upsert, [{ uid: "kakao:42", displayName: "a", photoURL: null }]);
  assert.ok(r.location.startsWith("/auth/kakao#"));
});

test("callback: 카카오 오류 응답은 사용자에게 그대로 보이지 않고 login=failed", async () => {
  const { cookie, state } = begin("/");
  const logs: string[] = [];
  const fakeFetch = (async () =>
    Response.json({ error: "invalid_grant", error_description: "authorization code not found SECRET-DETAIL" }, { status: 400 })) as typeof fetch;
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=c&state=${state}`,
    cookieValue: cookie,
    env: ENV,
    fetch: fakeFetch,
    getAdmin: noAdmin,
    log: (m) => logs.push(m),
  });
  assert.equal(r.location, "/?login=failed");
  assert.equal(r.location.includes("invalid_grant"), false);
  assert.equal(logs.join(" ").includes("SECRET-DETAIL"), false, "응답 본문 설명은 로그에도 남기지 않음");
  assert.match(logs.join(" "), /HTTP 400, invalid_grant/);
});

test("callback: firebase-admin 오류 → login=failed", async () => {
  const { cookie, state } = begin("/");
  const fakeFetch = (async (input: string | URL | Request) =>
    String(input) === KAKAO_TOKEN_URL ? Response.json({ access_token: "A" }) : Response.json({ id: 7 })) as typeof fetch;
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?code=c&state=${state}`,
    cookieValue: cookie,
    env: ENV,
    fetch: fakeFetch,
    getAdmin: () => {
      throw new Error("FIREBASE_SERVICE_ACCOUNT 값이 올바른 JSON이 아닙니다");
    },
    log: silent,
  });
  assert.equal(r.location, "/?login=failed");
});

test("callback: 쿠키 속 returnTo 가 조작돼도 안전한 경로로", async () => {
  const state = "T".repeat(43);
  const cookie = `${state}.${Buffer.from("//evil.com", "utf8").toString("base64url")}`;
  const r = await finishKakaoLogin({
    requestUrl: `${ORIGIN}${CALLBACK_PATH}?error=access_denied&state=${state}`,
    cookieValue: cookie,
    env: ENV,
    fetch: noFetch,
    getAdmin: noAdmin,
    log: silent,
  });
  assert.equal(r.location, "/?login=cancelled");
});
