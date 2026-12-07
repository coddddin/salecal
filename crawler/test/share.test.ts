import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaleEvent } from "../../src/data/types";
import { eventHeadline, eventPath, shareContent, timingText } from "../../src/lib/share";

const ev = (over: Partial<SaleEvent> = {}): SaleEvent => ({
  id: "oy-dec",
  brandId: "oliveyoung",
  title: "올영세일",
  start: "2026-12-10",
  end: "2026-12-16",
  status: "confirmed",
  sourceUrl: "https://example.com/a",
  verifiedAt: "2026-11-30T00:00:00Z",
  ...over,
});

test("share: 공유 경로는 id를 인코딩", () => {
  assert.equal(eventPath("oy-dec"), "/e/oy-dec");
  assert.equal(eventPath("a/b c"), "/e/a%2Fb%20c");
});

test("share: 제목에 브랜드가 없으면 앞에 붙임", () => {
  assert.equal(eventHeadline(ev(), "올리브영"), "올리브영 올영세일");
  assert.equal(eventHeadline(ev({ title: "무신사 블랙프라이데이" }), "무신사"), "무신사 블랙프라이데이");
  assert.equal(eventHeadline(ev(), undefined), "올영세일");
});

test("share: 오늘 기준 상태", () => {
  assert.equal(timingText(ev(), "2026-12-07"), "D-3");
  assert.equal(timingText(ev(), "2026-12-10"), "진행 중 · 6일 남음");
  assert.equal(timingText(ev(), "2026-12-16"), "오늘 마감");
  assert.equal(timingText(ev(), "2026-12-17"), "종료");
  assert.equal(timingText(ev({ start: "2026-12-07", end: "2026-12-07" }), "2026-12-07"), "오늘 마감");
});

test("share: 공유 문구에 기간·할인·예상 표시", () => {
  const s = shareContent(ev({ discount: "최대 70%", status: "expected" }), "올리브영", "2026-12-07");
  assert.equal(s.title, "[예상] 올리브영 올영세일");
  assert.match(s.text, /D-3/);
  assert.match(s.text, /최대 70%/);
  assert.match(s.text, /예상/);
  assert.equal(s.path, "/e/oy-dec");
});
