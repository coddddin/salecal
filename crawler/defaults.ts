import { DEFAULT_PATTERNS, DEFAULT_SOURCES } from "../src/data/sources";
import type { Pattern, Source } from "../src/data/types";
import type { Store } from "./store";

export const sourceKey = (s: Omit<Source, "id">) => `source:${s.kind ?? "page"}|${s.brandId}|${s.follow || s.kind === "news" || s.kind === "rss" ? s.query : s.url}`;
export const patternKey = (p: Omit<Pattern, "id">) => `pattern:${p.brandId}|${p.title}`;

/** 기본값에서 빠진(더 이상 쓰지 않는) 항목. 남아 있으면 한 번 지운다 */
export const OBSOLETE_SOURCE_KEYS = [
  "source:news|11st|십일절", // → 그랜드십일절
  "source:page|coupang|https://www.coupang.com", // 봇 차단(403)
  "source:page|ohou|https://ohou.se", // 홈페이지 전체 감시는 잡음이 많음 → 뉴스 검색
  "source:page|kurly|https://www.kurly.com",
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
  await store.setAppliedDefaults([...applied].sort());
  return { added, removed };
}
