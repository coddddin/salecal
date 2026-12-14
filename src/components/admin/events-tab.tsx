"use client";

import { collection, deleteDoc, doc, getDocs, getFirestore, updateDoc, writeBatch } from "firebase/firestore";
import { BadgeCheck, Database, Eye, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { refreshEvents } from "@/app/admin/actions";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { BRANDS } from "@/data/brands";
import { SEED_EVENTS } from "@/data/events";
import type { SaleEvent } from "@/data/types";
import { rangeLabel, todayKST } from "@/lib/dates";
import { firebaseApp } from "@/lib/firebase";
import { EventFormSheet } from "./event-form";

export function EventsTab() {
  const [events, setEvents] = useState<SaleEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<SaleEvent | "new" | null>(null);
  const [showPast, setShowPast] = useState(false);
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const { byId } = useBrands();
  const today = todayKST();

  const changed = (message: string) => {
    setMsg(message);
    setVersion((v) => v + 1);
    refreshEvents().catch(() => {});
  };

  useEffect(() => {
    let alive = true;
    getDocs(collection(db, "events"))
      .then((snap) => {
        if (!alive) return;
        setEvents(snap.docs.map((d) => ({ ...(d.data() as SaleEvent), id: d.id })).sort((a, b) => a.start.localeCompare(b.start)));
      })
      .catch((e) => alive && setMsg(String(e)));
    return () => {
      alive = false;
    };
  }, [db, version]);

  const run = async (label: string, fn: () => Promise<void>) => {
    setBusy(true);
    setMsg("");
    try {
      await fn();
      changed(`${label} 완료`);
    } catch (e) {
      setMsg(`${label} 실패: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const uploadSeed = () =>
    run("브랜드·예시 일정 업로드", async () => {
      const batch = writeBatch(db);
      for (const b of BRANDS) {
        const { id, ...rest } = b;
        batch.set(doc(db, "brands", id), rest);
      }
      for (const e of SEED_EVENTS) {
        const { id, ...rest } = e;
        batch.set(doc(db, "events", id), rest);
      }
      await batch.commit();
    });

  const deleteSamples = () => {
    if (!confirm(`예시 일정 ${sampleCount}개를 모두 삭제할까요?`)) return;
    run("예시 일정 삭제", async () => {
      const batch = writeBatch(db);
      for (const e of events ?? []) if (e.sample) batch.delete(doc(db, "events", e.id));
      await batch.commit();
    });
  };

  const confirmEvent = (e: SaleEvent) =>
    run(`"${e.title}" 확정 처리`, () => updateDoc(doc(db, "events", e.id), { status: "confirmed", verifiedAt: new Date().toISOString() }));

  // 신고 내용을 확인했는데 일정이 맞으면 다시 보이게 한다. 지금까지의 신고 수를 "확인함"으로 남겨
  // 수집기가 같은 신고로 다시 숨기지 않게 한다 (새 신고가 기준만큼 더 쌓이면 다시 숨김).
  const keepVisible = (e: SaleEvent) =>
    run(`"${e.title}" 다시 보이기`, () =>
      updateDoc(doc(db, "events", e.id), { hidden: false, reportsReviewed: e.reportCount ?? 0 }),
    );

  const removeEvent = (e: SaleEvent) => {
    if (!confirm(`"${e.title}" 일정을 삭제할까요?`)) return;
    run(`"${e.title}" 삭제`, () => deleteDoc(doc(db, "events", e.id)));
  };

  const sampleCount = events?.filter((e) => e.sample).length ?? 0;
  const shownEvents = events?.filter((e) => showPast || e.end >= today);
  const pastCount = (events?.length ?? 0) - (events?.filter((e) => e.end >= today).length ?? 0);

  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border bg-surface p-5">
        <div className="flex flex-wrap items-center gap-2">
          <h2 className="mr-auto text-lg font-bold">일정 관리</h2>
          <Button onClick={() => setEditing("new")}>
            <Plus /> 새 일정
          </Button>
        </div>
        <p className="text-sm text-muted">
          전체 {events?.length ?? "…"}개 · 예상 {events?.filter((e) => e.status === "expected").length ?? 0}개 · 예시 {sampleCount}개
        </p>
        {msg && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>}
      </section>

      <section className="overflow-hidden rounded-xl border bg-surface">
        <div className="flex items-center border-b px-5 py-3">
          <h2 className="font-bold">일정 목록</h2>
          <label className="ml-auto flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={showPast} onChange={(e) => setShowPast(e.target.checked)} />
            지난 일정 보기 ({pastCount})
          </label>
        </div>
        <ul className="divide-y">
          {shownEvents?.map((e) => (
            <li key={e.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-5 py-3 text-sm">
              <span className="w-36 shrink-0 text-muted tabular-nums">{rangeLabel(e.start, e.end, today)}</span>
              <span className="min-w-0 flex-1">
                <span className="mr-1.5 text-xs font-semibold text-muted">{byId[e.brandId]?.name}</span>
                <span className="font-medium">{e.title}</span>
                {e.sample && <span className="ml-1.5 rounded-full border border-dashed px-1.5 text-[11px] text-muted">예시</span>}
                {e.origin === "auto" && <span className="ml-1.5 text-[11px] text-muted">🤖 자동</span>}
                {e.origin === "pattern" && <span className="ml-1.5 text-[11px] text-muted">🔁 패턴 예상</span>}
                {e.hidden && (
                  <span className="ml-1.5 rounded-full bg-rose-500/15 px-1.5 text-[11px] text-danger">
                    {e.hiddenReason === "cancelled"
                      ? "취소·연기로 숨김"
                      : e.hiddenReason === "unsupported"
                        ? "근거 사라져 숨김"
                        : e.hiddenReason === "superseded"
                          ? "과거 기록으로 대체"
                          : `신고로 숨김 (${e.reportCount ?? 0})`}
                  </span>
                )}
              </span>
              <span className="flex items-center gap-1">
                {e.hidden && e.hiddenReason === "reports" && (
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => keepVisible(e)} title="신고를 확인했는데 일정이 맞으면 다시 보이게">
                    <Eye /> 다시 보이기
                  </Button>
                )}
                {e.status === "confirmed" ? (
                  <span className="rounded-full bg-live/15 px-2 py-0.5 text-xs font-semibold text-live">확정</span>
                ) : (
                  <Button variant="outline" size="sm" disabled={busy} onClick={() => confirmEvent(e)} title="공식 발표를 확인했으면 확정으로">
                    <BadgeCheck /> 확정하기
                  </Button>
                )}
                <Button variant="ghost" size="icon" onClick={() => setEditing(e)} aria-label={`${e.title} 수정`}>
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon" disabled={busy} onClick={() => removeEvent(e)} aria-label={`${e.title} 삭제`}>
                  <Trash2 />
                </Button>
              </span>
            </li>
          ))}
          {shownEvents?.length === 0 && <li className="px-5 py-8 text-center text-sm text-muted">일정이 없어요. &lsquo;새 일정&rsquo;으로 추가해 보세요.</li>}
        </ul>
      </section>

      <details className="rounded-xl border bg-surface p-5 text-sm">
        <summary className="cursor-pointer font-bold">예시 데이터 도구</summary>
        <div className="mt-3 flex flex-wrap gap-2">
          <Button variant="outline" onClick={uploadSeed} disabled={busy}>
            <Database /> 브랜드 {BRANDS.length}개 + 예시 일정 {SEED_EVENTS.length}개 다시 업로드
          </Button>
          <Button variant="outline" onClick={deleteSamples} disabled={busy || sampleCount === 0}>
            <Trash2 /> 예시 일정 {sampleCount}개 삭제
          </Button>
        </div>
      </details>

      <EventFormSheet
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={(m) => {
          setEditing(null);
          changed(m);
        }}
      />
    </>
  );
}
