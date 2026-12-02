/**
 * 개인 캘린더 피드 주소용 비밀 토큰. 추측할 수 없어야 하고 uid를 드러내면 안 된다.
 * 24바이트(192비트) 난수 → base64url 32글자.
 */
export function newFeedToken(): string {
  const bytes = new Uint8Array(24);
  crypto.getRandomValues(bytes);
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 주소로 들어온 토큰 형식 검사 (Firestore 읽기 전에 걸러냄) */
export function isFeedToken(s: string | null | undefined): s is string {
  return typeof s === "string" && /^[A-Za-z0-9_-]{24,64}$/.test(s);
}
