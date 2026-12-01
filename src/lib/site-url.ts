/** 사용자가 입력한 사이트 주소 정리. 잘못된 주소면 오류 메시지를 돌려준다. */
export function normalizeSiteUrl(input: string): { url: string; host: string } | { error: string } {
  let raw = input.trim();
  if (!raw) return { error: "사이트 주소를 입력해 주세요." };
  if (!/^https?:\/\//i.test(raw)) raw = `https://${raw}`;
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { error: "올바른 주소가 아니에요." };
  }
  const host = u.hostname.toLowerCase().replace(/^www\./, "");
  if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host) || /^\d+(\.\d+){3}$/.test(host)) return { error: "도메인 주소(예: musinsa.com)를 넣어 주세요." };
  if (raw.length > 300) return { error: "주소가 너무 길어요." };
  u.hash = "";
  return { url: u.href, host };
}
