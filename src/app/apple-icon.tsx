import { ImageResponse } from "next/og";

// iOS 홈 화면 아이콘 (app/icon.svg 와 같은 % 로고, 빌드 때 PNG로 생성)
export const size = { width: 180, height: 180 };
export const contentType = "image/png";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: "#c6f432" }}>
        <svg width="180" height="180" viewBox="0 0 64 64">
          <g fill="none" stroke="#0b0b0d" strokeWidth="6" strokeLinecap="round">
            <path d="M45 17 19 47" />
            <circle cx="21" cy="21" r="5.5" />
            <circle cx="43" cy="43" r="5.5" />
          </g>
        </svg>
      </div>
    ),
    size,
  );
}
