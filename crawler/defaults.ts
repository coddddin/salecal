import { COUPANG_NEWSROOM_URL, DEFAULT_PATTERNS, DEFAULT_SOURCES, LISTING_SOURCES_BLOCKED, MUSINSA_NEWSROOM_URL } from "../src/data/sources";
import type { Pattern, Source } from "../src/data/types";
import type { Store } from "./store";

export const sourceKey = (s: Omit<Source, "id">) => `source:${s.kind ?? "page"}|${s.brandId}|${s.follow || s.kind === "news" || s.kind === "rss" || s.kind === "discover" ? s.query : s.url}`;
export const patternKey = (p: Omit<Pattern, "id">) => `pattern:${p.brandId}|${p.title}`;

/** 기본값에서 빠진(더 이상 쓰지 않는) 항목. 남아 있으면 한 번 지운다 */
export const OBSOLETE_SOURCE_KEYS = [
  "source:news|11st|십일절", // → 그랜드십일절
  "source:page|coupang|https://www.coupang.com", // 봇 차단(403)
  "source:page|ohou|https://ohou.se", // 홈페이지 전체 감시는 잡음이 많음 → 뉴스 검색
  "source:page|kurly|https://www.kurly.com",
  "source:community|community|https://www.ppomppu.co.kr/rss.php?id=shopping", // 추정한 게시판 id가 틀림 (글 0개)
  // 공식몰 기획전 목록 7곳: robots.txt·403·리디렉션 반복으로 전부 막힘 (2026-12-10)
  ...LISTING_SOURCES_BLOCKED.map((s) => `source:listing|${s.brandId}|${s.url}`),
];

/**
 * 이미 적용된 기본 감시 대상의 필드를 한 번 바꾼다 (id마다 1회, `patch:<id>`로 기록).
 * key는 sourceKey 값 (follow/news/rss는 query 기준이라 url을 바꿔도 키는 그대로).
 * 적용 뒤 관리자가 고친 값은 다시 덮어쓰지 않는다. DEFAULT_SOURCES에는 같은 값이 이미 들어 있다.
 */
export const DEFAULT_PATCHES: { id: string; key: string; set: Partial<Source> }[] = [
  { id: "newsroom-url-2026-12-coupang-쿠가세", key: "source:page|coupang|쿠가세", set: { url: COUPANG_NEWSROOM_URL } },
  { id: "newsroom-url-2026-12-coupang-쿠패세", key: "source:page|coupang|쿠패세", set: { url: COUPANG_NEWSROOM_URL } },
  { id: "newsroom-url-2026-12-musinsa-무진장", key: "source:page|musinsa|무진장", set: { url: MUSINSA_NEWSROOM_URL } },
  { id: "newsroom-url-2026-12-29cm-이구위크", key: "source:page|29cm|이구위크", set: { url: MUSINSA_NEWSROOM_URL } },
  // 무신사 뉴스룸 목록은 링크 23개 중 검색어 글 0개 → 자바스크립트로 그리는 목록으로 보여 브라우저로 연다
  { id: "newsroom-render-2026-12-musinsa-무진장", key: "source:page|musinsa|무진장", set: { render: true } },
  { id: "newsroom-render-2026-12-29cm-이구위크", key: "source:page|29cm|이구위크", set: { render: true } },
  // 쿠팡 뉴스룸: 검색 페이지가 데이터센터 IP에 403을 자주 줌 → 브라우저로 열어 본다
  { id: "newsroom-render-2026-12-coupang-쿠가세", key: "source:page|coupang|쿠가세", set: { render: true } },
  { id: "newsroom-render-2026-12-coupang-쿠패세", key: "source:page|coupang|쿠패세", set: { render: true } },
  // CJ 뉴스룸은 robots.txt가 수집을 막아 끈다 (2026-12-02 실행 결과)
  { id: "cj-newsroom-robots-2026-12", key: "source:page|oliveyoung|올영세일", set: { enabled: false } },
  // 퀘이사존은 데이터센터 IP에 403 (봇 차단) → 우회하지 않고 끈다 (2026-12-07 실행 결과)
  {
    id: "quasarzone-403-2026-12",
    key: "source:community|community|https://quasarzone.com/bbs/qb_saleinfo",
    set: { enabled: false, note: "2026-12-07 실행에서 HTTP 403 (봇 차단) → 우회하지 않고 꺼 둠" },
  },
];

/**
 * 코드의 기본 감시 목록·반복 패턴을 Firestore에 맞춘다 (수집 실행 때마다).
 * - 처음 보는 기본값만 추가하고, 적용한 키를 기록한다 → 관리자가 지운 항목은 다시 만들지 않는다
 * - 더 이상 쓰지 않는 기본값은 한 번만 지운다
 */
export async function syncDefaults(store: Store): Promise<{ added: string[]; removed: string[] }> {
  const applied = new Set(await store.appliedDefaults());
  const sources = await store.allSources();
  const patterns = await store.allPatterns();
  const haveSource = new Set(sources.map(sourceKey));
  const havePattern = new Set(patterns.map(patternKey));
  const added: string[] = [];
  const removed: string[] = [];

  for (const s of DEFAULT_SOURCES) {
    const key = sourceKey(s);
    if (applied.has(key)) continue;
    if (!haveSource.has(key)) {
      await store.addSource(s);
      added.push(key);
    }
    applied.add(key);
  }
  for (const p of DEFAULT_PATTERNS) {
    const key = patternKey(p);
    if (applied.has(key)) continue;
    if (!havePattern.has(key)) {
      await store.addPattern(p);
      added.push(key);
    }
    applied.add(key);
  }
  for (const key of OBSOLETE_SOURCE_KEYS) {
    const mark = `removed:${key}`;
    if (applied.has(mark)) continue;
    for (const s of sources.filter((x) => sourceKey(x) === key)) {
      await store.deleteSource(s.id);
      removed.push(key);
    }
    applied.add(mark);
  }
  // 값 바꾸기 패치 (방금 추가한 기본값도 포함하려고 목록을 다시 읽는다)
  const current = await store.allSources();
  for (const patch of DEFAULT_PATCHES) {
    const mark = `patch:${patch.id}`;
    if (applied.has(mark)) continue;
    for (const s of current.filter((x) => sourceKey(x) === patch.key)) {
      // 주소가 바뀌면 이전 주소의 해시는 의미가 없으니 비운다
      await store.updateSource(s.id, { ...patch.set, ...(patch.set.url !== undefined && patch.set.url !== s.url ? { lastHash: "" } : {}) });
    }
    applied.add(mark);
  }
  await store.setAppliedDefaults([...applied].sort());
  return { added, removed };
}
