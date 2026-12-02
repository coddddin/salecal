import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * SSRF 방지: 사용자가 요청한 주소가 내부망(사설 IP, 루프백, 링크 로컬, 클라우드 메타데이터 등)을
 * 가리키지 않는지 확인한다.
 */
export function isPublicIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return false;
    if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
    if (a === 169 && b === 254) return false; // 링크 로컬 / 메타데이터
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    if (a === 192 && b === 0) return false;
    if (a === 198 && (b === 18 || b === 19)) return false;
    if (a >= 224) return false; // 멀티캐스트·예약
    return true;
  }
  if (isIP(ip) === 6) {
    const x = ip.toLowerCase();
    if (x === "::" || x === "::1") return false;
    if (x.startsWith("fe8") || x.startsWith("fe9") || x.startsWith("fea") || x.startsWith("feb")) return false; // 링크 로컬
    if (x.startsWith("fc") || x.startsWith("fd")) return false; // 사설
    if (x.startsWith("ff")) return false; // 멀티캐스트
    const mapped = x.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPublicIp(mapped[1]);
    return true;
  }
  return false;
}

export type Resolver = (host: string) => Promise<string[]>;

const dnsResolver: Resolver = async (host) => (await lookup(host, { all: true })).map((r) => r.address);

/** http(s), 기본 포트, 공인 IP로만 풀리는 주소인지 확인. 아니면 throw */
export async function assertPublicUrl(raw: string, resolve: Resolver = dnsResolver): Promise<URL> {
  const u = new URL(raw);
  if (u.protocol !== "http:" && u.protocol !== "https:") throw new Error("http(s) 주소만 허용");
  if (u.port && u.port !== "80" && u.port !== "443") throw new Error("기본 포트만 허용");
  if (u.username || u.password) throw new Error("계정 정보가 들어간 주소는 허용 안 함");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  const ips = isIP(host) ? [host] : await resolve(host);
  if (!ips.length || !ips.every(isPublicIp)) throw new Error("내부망 주소는 수집하지 않음");
  return u;
}
