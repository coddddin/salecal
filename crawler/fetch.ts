export const USER_AGENT = "SalecalBot/0.1 (+https://github.com/coddddin/salecal)";

export interface Fetcher {
  /** 페이지 HTML. 실패 시 throw */
  get(url: string): Promise<string>;
  /** robots.txt 상 이 주소를 가져가도 되는지 */
  allowed(url: string): Promise<boolean>;
}

const robotsCache = new Map<string, string[] | null>();

/** robots.txt에서 우리 봇(또는 *)에 해당하는 Disallow 목록. 파일이 없으면 null(=전부 허용) */
export function parseRobots(txt: string, agent = "salecalbot"): string[] {
  const groups: { agents: string[]; disallow: string[]; allow: string[] }[] = [];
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
        cur = { agents: [], disallow: [], allow: [] };
        groups.push(cur);
      }
      cur.agents.push(val.toLowerCase());
      lastWasAgent = true;
    } else {
      lastWasAgent = false;
      if (!cur) continue;
      if (key === "disallow" && val) cur.disallow.push(val);
      if (key === "allow" && val) cur.allow.push(val);
    }
  }
  const mine = groups.find((g) => g.agents.some((a) => a !== "*" && agent.includes(a)));
  const star = groups.find((g) => g.agents.includes("*"));
  const g = mine ?? star;
  if (!g) return [];
  // Allow가 더 구체적인 경우는 단순화를 위해 Disallow에서 제외하지 않는다 (보수적으로 판단)
  return g.disallow;
}

export function pathAllowed(disallow: string[], path: string): boolean {
  return !disallow.some((rule) => {
    const pattern = "^" + rule.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\\\$$/, "$");
    return new RegExp(pattern).test(path);
  });
}

async function fetchText(url: string, timeoutMs = 20_000): Promise<Response> {
  return fetch(url, {
    headers: { "User-Agent": USER_AGENT, "Accept-Language": "ko-KR,ko;q=0.9,en;q=0.8" },
    redirect: "follow",
    signal: AbortSignal.timeout(timeoutMs),
  });
}

export const httpFetcher: Fetcher = {
  async get(url) {
    const res = await fetchText(url);
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const type = res.headers.get("content-type") ?? "";
    if (!type.includes("html") && !type.includes("text")) throw new Error(`HTML이 아님 (${type})`);
    const text = await res.text();
    return text.slice(0, 3_000_000);
  },
  async allowed(url) {
    const u = new URL(url);
    if (!robotsCache.has(u.origin)) {
      try {
        const res = await fetchText(`${u.origin}/robots.txt`, 10_000);
        robotsCache.set(u.origin, res.ok ? parseRobots(await res.text()) : null);
      } catch {
        robotsCache.set(u.origin, null);
      }
    }
    const rules = robotsCache.get(u.origin);
    return !rules || pathAllowed(rules, u.pathname + u.search);
  },
};
