import { backoffMs, fetchWithRetry, politeWait, sleep } from "./http";
import { assertPublicUrl } from "./net-guard";

export const USER_AGENT = "SalecalBot/0.1 (+https://github.com/coddddin/salecal)";
const MAX_BYTES = 3_000_000;
const MAX_REDIRECTS = 5;

export interface GetOptions {
  /** 자바스크립트로 그리는 페이지: 실제 브라우저로 연다 (관리자가 등록한 감시 페이지만) */
  render?: boolean;
}

export interface Fetcher {
  /** 페이지 HTML. 실패 시 throw */
  get(url: string, opts?: GetOptions): Promise<string>;
  /** robots.txt 상 이 주소를 가져가도 되는지 */
  allowed(url: string): Promise<boolean>;
}

/** robots.txt에서 우리 봇(없으면 *)에 해당하는 Disallow 목록 */
export function parseRobots(txt: string, agent = "salecalbot"): string[] {
  const groups: { agents: string[]; disallow: string[] }[] = [];
  let cur: (typeof groups)[number] | null = null;
  let lastWasAgent = false;
  for (const raw of txt.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = line.match(/^([a-z-]+)\s*:\s*(.*)$/i);
    if (!m) continue;
    const key = m[1].toLowerCase();
    const val = m[2].trim();
    if (key === "user-agent") {
      if (!cur || !lastWasAgent) {
        cur = { agents: [], disallow: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (cur && key === "disallow" && val) cur.disallow.push(val);
    }
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  // Allow 규칙은 무시하고 Disallow만 본다 (보수적으로 판단)
  return (mine ?? star)?.disallow ?? [];
}

export function pathAllowed(disallow: string[], path: string): boolean {
  return !disallow.some((rule) => {
    const pattern = "^" + rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$");
    return new RegExp(pattern).test(path);
  });
}

/** 리디렉션을 한 단계씩 따라가며 매번 공인 주소인지 확인 */
async function safeFetch(url: string, timeoutMs: number): Promise<Response> {
  let current = url;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    await assertPublicUrl(current);
    const res = await fetchWithRetry(
      current,
      { headers: { "User-Agent": USER_AGENT, "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8" }, redirect: "manual" },
      timeoutMs,
    );
    const loc = res.headers.get("location");
    if (res.status >= 300 && res.status < 400 && loc) {
      current = new URL(loc, current).href;
      continue;
    }
    return res;
  }
  throw new Error("리디렉션이 너무 많음");
}

/**
 * 바이트를 글자로. 문자 집합은 Content-Type → XML 선언(encoding="…") → <meta charset> 순서로 찾고, 없으면 UTF-8.
 * (뽐뿌 RSS·일부 언론사처럼 EUC-KR로 주는 곳이 있어 UTF-8로만 읽으면 한글이 깨진다)
 */
export function decodeBody(bytes: Uint8Array, contentType = ""): string {
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 2048));
  const charset =
    contentType.match(/charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
    head.match(/<\?xml[^>]*encoding\s*=\s*["']([\w-]+)/i)?.[1] ??
    head.match(/<meta[^>]+charset\s*=\s*["']?([\w-]+)/i)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(charset.toLowerCase()).decode(bytes);
  } catch {
    return new TextDecoder().decode(bytes); // 모르는 문자 집합
  }
}

/** 본문을 최대 MAX_BYTES까지만 읽는다 */
async function readCapped(res: Response): Promise<string> {
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (size < MAX_BYTES) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    size += value.byteLength;
  }
  await reader.cancel().catch(() => {});
  return decodeBody(Buffer.concat(chunks).subarray(0, MAX_BYTES), res.headers.get("content-type") ?? "");
}

/** 브라우저 실행 부분 (테스트에서 가짜로 바꾼다) */
export interface BrowserPage {
  goto(url: string, opts: { waitUntil: "domcontentloaded" | "networkidle"; timeout: number }): Promise<{ status(): number } | null>;
  /** 잠깐 기다리기 (스크립트가 목록을 그릴 시간). 테스트용 가짜에는 없어도 됨 */
  waitForTimeout?(ms: number): Promise<void>;
  /** 최종 주소 (리디렉션 뒤). 테스트용 가짜에는 없어도 됨 */
  url?(): string;
  content(): Promise<string>;
  innerText(selector: string): Promise<string>;
}
export type BrowserLauncher = () => Promise<{ page: BrowserPage; close(): Promise<void> }>;

const launchChromium: BrowserLauncher = async () => {
  // 필요할 때만 불러온다 (GitHub Actions에서 설치)
  const { chromium } = await import("playwright");
  const browser = await chromium.launch();
  const page = await browser.newPage({ userAgent: USER_AGENT, locale: "ko-KR" });
  // SSRF 방지: 첫 주소와 최종 주소만이 아니라 페이지가 여는 모든 요청(리디렉션 중간 단계, 스크립트의 fetch,
  // 이미지 등)도 공인 주소인지 확인하고, 내부망(사설 IP·메타데이터 주소 등)으로 가는 요청은 막는다.
  const checked = new Map<string, Promise<boolean>>();
  await page.route("**/*", async (route) => {
    const url = route.request().url();
    let key: string;
    try {
      const u = new URL(url);
      if (u.protocol === "data:" || u.protocol === "blob:") return route.continue();
      key = `${u.protocol}//${u.host}`;
    } catch {
      return route.abort("blockedbyclient");
    }
    let ok = checked.get(key);
    if (!ok) {
      ok = assertPublicUrl(url).then(() => true, () => false);
      checked.set(key, ok);
    }
    return (await ok) ? route.continue() : route.abort("blockedbyclient");
  });
  return { page, close: () => browser.close() };
};

export const MIN_RENDERED_TEXT = 200;

/** 브라우저로 한 페이지 여는 데 쓰는 최대 시간 (페이지가 멈춰도 수집 전체가 멈추지 않게) */
export const RENDER_TIMEOUT_MS = 90_000;

export async function renderWithBrowser(url: string, launch: BrowserLauncher = launchChromium): Promise<string> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error("브라우저 시간 초과")), RENDER_TIMEOUT_MS);
  });
  return Promise.race([renderOnce(url, launch), timeout]).finally(() => clearTimeout(timer));
}

async function renderOnce(url: string, launch: BrowserLauncher): Promise<string> {
  await assertPublicUrl(url);
  const host = new URL(url).host;
  const { page, close } = await launch();
  try {
    let status = 0;
    for (let attempt = 0; attempt < 2; attempt++) {
      await politeWait(host);
      // 'networkidle'은 광고·추적 요청이 끝없이 이어지는 사이트에서 시간 초과가 나서, 문서 로드 + 2초로 기다린다
      status = (await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 }))?.status() ?? 0;
      await page.waitForTimeout?.(2_000);
      if (status !== 403) break;
      if (attempt === 0) await sleep(backoffMs(0)); // 403이면 한 번만 더 시도
    }
    if (status === 403) throw new Error("HTTP 403");
    // 리디렉션으로 도착한 최종 주소도 공인 주소인지 확인 (Google 뉴스 링크 → 언론사 기사)
    const finalUrl = page.url?.();
    if (finalUrl && finalUrl !== url) await assertPublicUrl(finalUrl);
    const text = await page.innerText("body").catch(() => "");
    if (text.replace(/\s+/g, " ").trim().length < MIN_RENDERED_TEXT) throw new Error("브라우저로 열었지만 내용이 거의 없음 (차단 가능성)");
    return (await page.content()).slice(0, MAX_BYTES);
  } finally {
    await close();
  }
}

const robotsCache = new Map<string, string[] | null>();

export const httpFetcher: Fetcher = {
  async get(url, opts) {
    if (opts?.render) return renderWithBrowser(url);
    const res = await safeFetch(url, 20_000);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (!/html|text|xml/.test(type)) throw new Error(`HTML이 아님 (${type})`);
    return readCapped(res);
  },
  async allowed(url) {
    const u = new URL(url);
    if (!robotsCache.has(u.origin)) {
      try {
        const res = await safeFetch(`${u.origin}/robots.txt`, 10_000);
        robotsCache.set(u.origin, res.ok ? parseRobots(await readCapped(res)) : null);
      } catch {
        robotsCache.set(u.origin, null);
      }
    }
    const rules = robotsCache.get(u.origin);
    return !rules || pathAllowed(rules, u.pathname + u.search);
  },
};
