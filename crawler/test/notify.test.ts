import assert from "node:assert/strict";
import { test } from "node:test";
import type { Firestore } from "firebase-admin/firestore";
import type { SaleEvent } from "../../src/data/types";
import { runNotify } from "../notify";

const ev: SaleEvent = {
  id: "e1",
  brandId: "oliveyoung",
  title: "올영세일",
  start: "2026-12-20",
  end: "2026-12-26",
  status: "confirmed",
  sourceUrl: "https://example.com/a",
  verifiedAt: "2026-12-01T00:00:00Z",
};

/** runNotify가 쓰는 만큼만 흉내 낸 Firestore. getAll()은 진짜처럼 인자가 없으면 던진다 */
function fakeDb(events: SaleEvent[]) {
  const writes: string[] = [];
  const ref = (col: string, id: string) => ({ id, path: `${col}/${id}` });
  const snap = (docs: { id: string; data: () => unknown }[]) => ({ docs, size: docs.length, empty: !docs.length });
  const db = {
    collectionGroup: () => ({ get: async () => snap([]) }),
    collection: (col: string) => ({
      doc: (id: string) => ref(col, id),
      get: async () => snap([]),
      where: () => ({
        get: async () => snap(col === "events" ? events.map((e) => ({ id: e.id, data: () => e })) : []),
      }),
    }),
    getAll: async (...refs: { id: string }[]) => {
      if (!refs.length) throw new Error('Function "Firestore.getAll()" requires at least 1 argument.');
      return refs.map((r) => ({ id: r.id, exists: false, data: () => undefined }));
    },
    batch: () => ({
      set: (r: { path: string }) => void writes.push(r.path),
      delete: () => {},
      commit: async () => {},
    }),
  };
  return { db: db as unknown as Firestore, writes };
}

const opts = {
  today: "2026-12-20",
  site: "",
  dryRun: false,
  vapid: { subject: "https://example.com", publicKey: "x", privateKey: "y" },
};

test("notify: 푸시 구독자가 한 명도 없어도 실패하지 않고, 일정 상태는 기록", async () => {
  const { db, writes } = fakeDb([ev]);
  const summary = await runNotify(db, opts);
  assert.equal(summary.users, 0);
  assert.equal(summary.planned, 0);
  assert.deepEqual(writes, ["eventStatus/e1"]);
});

test("notify: 구독자도 일정도 없으면 아무것도 쓰지 않고 끝남", async () => {
  const { db, writes } = fakeDb([]);
  const summary = await runNotify(db, opts);
  assert.equal(summary.users, 0);
  assert.deepEqual(writes, []);
});
