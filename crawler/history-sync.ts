import { createHash } from "node:crypto";
import { HISTORY } from "../src/data/history";
import type { HistoryEntry } from "../src/data/history/types";
import type { SaleEvent } from "../src/data/types";
import { seriesNamesByBrand } from "./history-model";
import type { Store } from "./store";

const norm = (s: string) => s.replace(/\s+/g, "").toLowerCase();
const HIST_PREFIX = "hist-";

/** 과거 기록 한 줄의 고정 문서 id (brandId|series|start 해시) */
export function historyEventId(e: Pick<HistoryEntry, "brandId" | "series" | "start">): string {
  return HIST_PREFIX + createHash("sha256").update(`${e.brandId}|${e.series}|${e.start}`).digest("hex").slice(0, 16);
}

const CONF_LABEL: Record<HistoryEntry["confidence"], string> = { official: "공식 발표", press: "언론 보도", secondary: "2차 정리 자료" };

/** 과거 기록 → 지난 일정 문서 (Firestore에 undefined 값을 넣지 않도록 필요한 칸만) */
export function historyEvent(e: HistoryEntry, now: string): Omit<SaleEvent, "id"> {
  const notes = [`최근 5년 과거 기록 (${CONF_LABEL[e.confidence]})`];
  if (e.endEstimated) notes.push("종료일은 추정");
  if (e.note) notes.push(e.note);
  return {
    brandId: e.brandId,
    title: e.series,
    start: e.start,
    end: e.end,
    status: "confirmed",
    origin: "history",
    summary: notes.join(" · "),
    sourceUrl: e.sourceUrl,
    verifiedAt: now,
    basis: e.confidence === "official" ? "page" : "news",
  };
}

const CONTENT_KEYS = ["title", "start", "end", "status", "summary", "sourceUrl", "basis"] as const;

export interface HistorySyncResult {
  created: number;
  updated: number;
  removed: number;
  /** 관리자가 고친(manual) 문서라 건드리지 않음 */
  protected: number;
  /** 수집기·관리자가 이미 같은 회차를 등록해 둬서 만들지 않음 */
  duplicates: number;
  /** 같은 회차의 과거 기록이 생겨 숨긴 지난 '예상' 일정 수 */
  superseded?: number;
}

/**
 * 과거 기록(src/data/history) 중 이미 끝난 회차를 지난 일정으로 Firestore에 넣는다 (수집 실행 전에).
 * - 문서 id는 hist-<해시>로 고정 → 몇 번 실행해도 같은 문서 (값이 같으면 쓰지 않음)
 * - 관리자가 고친 문서(origin manual)는 덮어쓰지 않고, 관리자가 지운 문서는 다시 만들지 않는다 (meta/defaults에 기록)
 * - 같은 회차를 수집기·관리자가 이미 등록해 뒀으면(같은 브랜드·같은 행사·기간 겹침) 만들지 않는다
 * - 기록에서 빠지거나 날짜가 고쳐진(id가 바뀐) 옛 문서는 지운다 (origin history인 것만)
 * 지난 일정이라 예상·자기 교정·숨김 대상이 아니다 (selfCorrect는 auto만, 예측은 오늘 이후만 본다).
 */
export async function syncHistory(
  store: Store,
  today: string,
  opts: { now?: string; history?: HistoryEntry[] } = {},
): Promise<HistorySyncResult> {
  const now = opts.now ?? new Date().toISOString();
  const history = opts.history ?? HISTORY;
  const result: HistorySyncResult = { created: 0, updated: 0, removed: 0, protected: 0, duplicates: 0 };
  const events = [...(await store.events())]; // 저장소 배열을 직접 바꾸지 않도록 복사
  const byId = new Map(events.map((e) => [e.id, e]));
  const appliedList = await store.appliedDefaults();
  const applied = new Set(appliedList);
  const names = seriesNamesByBrand(history.map((h) => ({ brandId: h.brandId, series: h.series })));
  const allIds = new Set(history.map(historyEventId));

  const seen = new Set<string>();
  for (const h of history) {
    if (h.end >= today) continue; // 아직 안 끝난 회차는 수집기가 다룬다
    const id = historyEventId(h);
    if (seen.has(id)) continue;
    seen.add(id);
    const mark = `history:${id}`;
    const want = historyEvent(h, now);
    const doc = byId.get(id);
    if (doc) {
      applied.add(mark);
      if (doc.origin !== "history") {
        result.protected++;
        continue;
      }
      const patch: Partial<SaleEvent> = {};
      for (const k of CONTENT_KEYS) if (doc[k] !== want[k]) Object.assign(patch, { [k]: want[k] });
      if (Object.keys(patch).length) {
        patch.verifiedAt = now;
        await store.updateEvent(id, patch);
        Object.assign(doc, patch);
        result.updated++;
      }
      continue;
    }
    if (applied.has(mark)) continue; // 관리자가 지움
    if (isRecorded(h, events, names.get(h.brandId) ?? [])) {
      result.duplicates++;
      continue;
    }
    await store.putEvent(id, want);
    events.push({ ...want, id });
    applied.add(mark);
    result.created++;
  }

  // 기록에서 빠졌거나 날짜가 바뀐 옛 과거 기록 문서 정리 (관리자가 고친 건 그대로)
  for (const e of events) {
    if (!e.id.startsWith(HIST_PREFIX) || e.origin !== "history" || allIds.has(e.id)) continue;
    await store.deleteEvent(e.id);
    applied.delete(`history:${e.id}`);
    result.removed++;
  }

  // 확정되지 못하고 지나간 '예상' 일정이 같은 회차의 과거 기록과 겹치면 숨긴다 (달력에 같은 세일이 두 번 보이지 않게)
  for (const e of events) {
    if (e.origin !== "pattern" || e.status !== "expected" || e.hidden || e.end >= today) continue;
    const own = norm(e.title);
    const twin = events.some(
      (h) =>
        h.origin === "history" &&
        !h.hidden &&
        h.brandId === e.brandId &&
        h.start <= e.end &&
        h.end >= e.start &&
        (norm(h.title).includes(own) || own.includes(norm(h.title))),
    );
    if (twin) {
      await store.updateEvent(e.id, { hidden: true, hiddenReason: "superseded" });
      e.hidden = true;
      result.superseded = (result.superseded ?? 0) + 1;
    }
  }

  if (applied.size !== appliedList.length || appliedList.some((k) => !applied.has(k))) {
    await store.setAppliedDefaults([...applied].sort());
  }
  return result;
}

/** 같은 브랜드에 이 회차와 기간이 겹치는 같은 행사 일정이 이미 있는지 (예상·예시·과거 기록 문서는 제외) */
function isRecorded(h: HistoryEntry, events: SaleEvent[], names: string[]): boolean {
  const own = norm(h.series);
  const others = names.map(norm).filter((n) => n !== own);
  return events.some((e) => {
    if (e.brandId !== h.brandId || e.origin === "pattern" || e.origin === "history" || e.sample || e.status !== "confirmed") return false;
    if (!(e.start <= h.end && e.end >= h.start)) return false;
    const t = norm(e.title);
    return t.includes(own) || !others.some((n) => t.includes(n));
  });
}
