/**
 * PWA 아이콘 PNG 만들기 (app/icon.svg 와 같은 % 로고): pnpm exec tsx scripts/gen-icons.tsx
 * 결과는 public/icons/ 에 저장되고 저장소에 커밋한다. 로고를 바꿨을 때만 다시 실행.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { ImageResponse } from "next/og";

const LIME = "#c6f432";
const INK = "#0b0b0d";

function logo(size: number, opts: { pad?: number; bg?: string; fg?: string } = {}) {
  const { pad = 0, bg = LIME, fg = INK } = opts;
  const inner = Math.round(size * (1 - pad * 2));
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: bg }}>
      <svg width={inner} height={inner} viewBox="0 0 64 64">
        <g fill="none" stroke={fg} strokeWidth="6" strokeLinecap="round">
          <path d="M45 17 19 47" />
          <circle cx="21" cy="21" r="5.5" />
          <circle cx="43" cy="43" r="5.5" />
        </g>
      </svg>
    </div>
  );
}

const targets: [string, number, Parameters<typeof logo>[1]][] = [
  ["icon-192.png", 192, {}],
  ["icon-512.png", 512, {}],
  // maskable: 안드로이드가 원·둥근 사각형으로 잘라도 로고가 남도록 여백 (안전 영역 80%)
  ["maskable-512.png", 512, { pad: 0.14 }],
  // 안드로이드 상태 표시줄용 단색 배지 (흰색 + 투명 배경)
  ["badge-96.png", 96, { bg: "transparent", fg: "#ffffff" }],
];

async function main() {
  mkdirSync("public/icons", { recursive: true });
  for (const [name, size, opts] of targets) {
    const res = new ImageResponse(logo(size, opts), { width: size, height: size });
    writeFileSync(`public/icons/${name}`, Buffer.from(await res.arrayBuffer()));
    console.log("public/icons/" + name);
  }
}

void main();
