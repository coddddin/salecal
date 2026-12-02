import { ImageResponse } from "next/og";

// 공유 미리보기 이미지 (빌드 때 한 번 만들어 정적 파일로 제공)
// next/og 기본 내장 폰트는 라틴 문자만 있어 한글이 깨진다. 폰트 파일을 읽거나 내려받지 않도록
// 이미지 안 글자는 영문 브랜드로 두고, 한글 설명은 og:title/og:description 메타 태그가 맡는다.
export const alt = "세일캘린더 (SaleCal) — 쇼핑몰 세일 일정을 한 달력에서";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LIME = "#c6f432";
const BG = "#0b0b0d";

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "center",
          padding: "0 96px",
          background: BG,
          color: "#f2f2f3",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
          <svg width="180" height="180" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill={LIME} />
            <g fill="none" stroke={BG} strokeWidth="6" strokeLinecap="round">
              <path d="M45 17 19 47" />
              <circle cx="21" cy="21" r="5.5" />
              <circle cx="43" cy="43" r="5.5" />
            </g>
          </svg>
          <div style={{ fontSize: 140, fontWeight: 800, letterSpacing: -4 }}>SaleCal</div>
        </div>
        <div style={{ marginTop: 48, fontSize: 48, color: "#8d8d96" }}>Every big shopping sale, on one calendar.</div>
        <div style={{ marginTop: 40, display: "flex", gap: 16 }}>
          {["Olive Young", "Musinsa", "Coupang", "Steam"].map((name) => (
            <div
              key={name}
              style={{ fontSize: 30, padding: "10px 24px", borderRadius: 999, border: "2px solid #26262c", color: LIME }}
            >
              {name}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
