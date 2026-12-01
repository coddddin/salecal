"use client";

import { collection, deleteDoc, doc, getDocs, getFirestore, updateDoc, writeBatch } from "firebase/firestore";
import { ArrowLeft, BadgeCheck, Copy, Database, Pencil, Plus, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";
import { EventFormSheet } from "@/components/admin/event-form";
import { BRANDS, BRAND_BY_ID } from "@/data/brands";
import { SEED_EVENTS } from "@/data/events";
import type { SaleEvent } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { rangeLabel, todayKST } from "@/lib/dates";
import { useAuth } from "@/lib/use-auth";
import { refreshEvents } from "./actions";

export default function AdminPage() {
  const { user, isAdmin, loading } = useAuth();

  return (
    <main className="mx-auto flex max-w-3xl flex-col gap-6 px-4 py-8">
      <header className="flex items-center gap-3">
        <Button variant="ghost" size="icon" asChild aria-label="달력으로">
          <Link href="/">
            <ArrowLeft />
          </Link>
        </Button>
        <h1 className="text-2xl font-bold">관리자</h1>
        <div className="ml-auto">
          <UserMenu />
        </div>
      </header>

      {loading ? (
        <p className="text-muted">확인 중…</p>
      ) : !user ? (
        <p className="rounded-xl border p-6 text-muted">관리자 기능을 쓰려면 Google로 로그인하세요.</p>
      ) : !isAdmin ? (
        <NotAdmin uid={user.uid} />
      ) : (
        <AdminTools />
      )}
    </main>
  );
}

function NotAdmin({ uid }: { uid: string }) {
  return (
    <section className="flex flex-col gap-3 rounded-xl border bg-surface p-6">
      <h2 className="text-lg font-bold">아직 관리자가 아니에요</h2>
      <p className="text-sm text-muted">Firebase 콘솔 → Firestore Database → 데이터에서 아래처럼 문서를 하나 만들면 관리자가 됩니다.</p>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        <li>
          <b>컬렉션 시작</b> → 컬렉션 ID: <code className="rounded bg-surface-2 px-1">admins</code>
        </li>
        <li>문서 ID: 아래 내 UID</li>
        <li>
          필드 하나 추가: <code className="rounded bg-surface-2 px-1">role</code> (string) = <code className="rounded bg-surface-2 px-1">owner</code>
        </li>
        <li>저장 후 이 페이지 새로고침</li>
      </ol>
      <div className="flex items-center gap-2 rounded-lg bg-surface-2 p-3 font-mono text-sm">
        <span className="min-w-0 flex-1 truncate">{uid}</span>
        <Button variant="outline" size="sm" onClick={() => navigator.clipboard.writeText(uid)}>
          <Copy /> 복사
        </Button>
      </div>
    </section>
  );
}

function AdminTools() {
  const [events, setEvents] = useState<SaleEvent[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState<SaleEvent | "new" | null>(null);
  const [showPast, setShowPast] = useState(false);
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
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
              <span className="w-36 shrink-0 text-muted tabular-nums">{rangeLabel(e.start, e.end)}</span>
              <span className="min-w-0 flex-1">
                <span className="mr-1.5 text-xs font-semibold text-muted">{BRAND_BY_ID[e.brandId]?.name}</span>
                <span className="font-medium">{e.title}</span>
                {e.sample && <span className="ml-1.5 rounded-full border border-dashed px-1.5 text-[11px] text-muted">예시</span>}
              </span>
              <span className="flex items-center gap-1">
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
