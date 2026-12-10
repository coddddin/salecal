/**
 * 요청 공통 규칙: 재시도(백오프)와 호스트별 간격(예의).
 * sleep·시계·난수는 테스트에서 바꿔 끼울 수 있다.
 */

/** 재시도 사이 대기 (1회차 후 2초, 2회차 후 5초) + 최대 1초 무작위 */
export const BACKOFF_MS = [2000, 5000];
export const JITTER_MS = 1000;
/** Retry-After 상한 (초) */
export const RETRY_AFTER_CAP_S = 15;
/** 같은 호스트로 가는 요청 사이 최소 간격 */
export const HOST_GAP_MS = 1500;
/**
 * 호출 한도가 정해진 공식 API는 간격을 짧게 (웹 페이지가 아니라 키로 쓰는 검색 API라 사이트에 부담을 주지 않음).
 * 여기 없는 호스트는 HOST_GAP_MS
 */
export const HOST_GAP_OVERRIDES: Record<string, number> = { "dapi.kakao.com": 300 };

const realSleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
let sleepImpl: (ms: number) => Promise<void> = realSleep;
let randomImpl: () => number = Math.random;
let nowImpl: () => number = Date.now;

/** 테스트용: sleep/난수/시계 교체. 인자 없이 호출하면 원래대로 되돌린다 */
export function setSleep(fn?: (ms: number) => Promise<void>, opts?: { random?: () => number; now?: () => number }) {
  sleepImpl = fn ?? realSleep;
  randomImpl = opts?.random ?? Math.random;
  nowImpl = opts?.now ?? Date.now;
}
export const sleep = (ms: number) => sleepImpl(ms);

const lastRequestAt = new Map<string, number>();
export const resetHostClock = () => lastRequestAt.clear();

/** 같은 호스트에는 HOST_GAP_MS 간격을 두고 요청한다 (동시 호출도 줄을 세운다) */
export async function politeWait(host: string): Promise<void> {
  const now = nowImpl();
  const slot = Math.max(now, (lastRequestAt.get(host) ?? -Infinity) + (HOST_GAP_OVERRIDES[host] ?? HOST_GAP_MS));
  lastRequestAt.set(host, slot);
  if (slot > now) await sleepImpl(slot - now);
}

export const isRetryableStatus = (s: number) => s === 403 || s === 429 || s >= 500;

/** Retry-After(초 단위만 지원)를 ms로. 없거나 해석 불가면 undefined. 상한 15초 */
export function retryAfterMs(res: Pick<Response, "headers">): number | undefined {
  const v = res.headers.get("retry-after");
  if (!v || !/^\d+(\.\d+)?$/.test(v.trim())) return undefined;
  return Math.min(Number(v), RETRY_AFTER_CAP_S) * 1000;
}

export const backoffMs = (retryIndex: number) => BACKOFF_MS[retryIndex] + randomImpl() * JITTER_MS;

/**
 * fetch를 재시도와 함께 실행. 403/429/5xx와 네트워크·타임아웃 오류는 최대 2번 다시 시도한다.
 * 404 등 그 밖의 응답은 그대로 돌려준다. 재시도를 다 써도 상태가 나쁘면 마지막 응답을 돌려주고,
 * 네트워크 오류면 마지막 오류를 던진다.
 */
export async function fetchWithRetry(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const host = new URL(url).host;
  for (let attempt = 0; ; attempt++) {
    const last = attempt >= BACKOFF_MS.length;
    await politeWait(host);
    let res: Response;
    try {
      res = await fetch(url, { ...init, signal: AbortSignal.timeout(timeoutMs) });
    } catch (err) {
      if (last) throw err;
      await sleepImpl(backoffMs(attempt));
      continue;
    }
    if (!isRetryableStatus(res.status) || last) return res;
    const wait = retryAfterMs(res) ?? backoffMs(attempt);
    await res.body?.cancel().catch(() => {});
    await sleepImpl(wait);
  }
}
