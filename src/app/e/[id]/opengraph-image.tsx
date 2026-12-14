import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import { rangeLabel } from "@/lib/dates";
import { displayTitle } from "@/lib/display";
import { timingText } from "@/lib/share";
import { loadShared } from "./data";

// 일정 공유 카드 (카카오톡·슬랙 미리보기). 한글이 나와야 해서 Pretendard 폰트를 읽어 넣는다.
export const alt = "세일캘린더 일정 카드";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LIME = "#c6f432";
const BG = "#0b0b0d";
const FONT_DIR = join(process.cwd(), "node_modules/pretendard/dist/web/static/woff");

let fonts: Promise<{ name: string; data: Buffer; weight: 500 | 800 }[]> | null = null;
function loadFonts() {
  fonts ??= Promise.all([
    readFile(join(FONT_DIR, "Pretendard-Medium.woff")).then((data) => ({ name: "Pretendard", data, weight: 500 as const })),
    readFile(join(FONT_DIR, "Pretendard-ExtraBold.woff")).then((data) => ({ name: "Pretendard", data, weight: 800 as const })),
  ]);
  return fonts;
}

export default async function Image({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ today, event, brand }, fontData] = await Promise.all([loadShared(id), loadFonts()]);
  const title = event ? displayTitle(event.title) : "세일 일정";
  const timing = event ? timingText(event, today) : "";
  const ended = timing === "종료";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", padding: "64px 80px", background: BG, color: "#f2f2f3", fontFamily: "Pretendard" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <svg width="56" height="56" viewBox="0 0 64 64">
            <rect width="64" height="64" rx="14" fill={LIME} />
            <g fill="none" stroke={BG} strokeWidth="6" strokeLinecap="round">
              <path d="M45 17 19 47" />
              <circle cx="21" cy="21" r="5.5" />
              <circle cx="43" cy="43" r="5.5" />
            </g>
          </svg>
          <div style={{ fontSize: 32, fontWeight: 800, color: "#8d8d96" }}>세일캘린더</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", flex: 1, justifyContent: "center" }}>
          {brand && <div style={{ fontSize: 44, fontWeight: 800, color: LIME }}>{brand.name}</div>}
          <div style={{ marginTop: 8, fontSize: title.length > 16 ? 72 : 92, fontWeight: 800, lineHeight: 1.1, letterSpacing: -2 }}>{title}</div>
          {event && (
            <div style={{ display: "flex", alignItems: "center", gap: 20, marginTop: 36, fontSize: 40, fontWeight: 500 }}>
              <div style={{ display: "flex" }}>{rangeLabel(event.start, event.end, today)}</div>
              <div
                style={{
                  display: "flex",
                  padding: "6px 22px",
                  borderRadius: 999,
                  fontWeight: 800,
                  background: ended ? "#26262c" : LIME,
                  color: ended ? "#8d8d96" : BG,
                }}
              >
                {timing}
              </div>
              {event.status === "expected" && (
                <div style={{ display: "flex", padding: "4px 20px", borderRadius: 999, border: "3px dashed #8d8d96", color: "#c9c9cf", fontSize: 34 }}>예상</div>
              )}
            </div>
          )}
        </div>

        {event?.discount && <div style={{ display: "flex", fontSize: 44, fontWeight: 800, color: "#ff8fa3" }}>{event.discount}</div>}
      </div>
    ),
    { ...size, fonts: await fontData },
  );
}
