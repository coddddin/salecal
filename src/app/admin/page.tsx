"use client";

import { collection, doc, getDocs, getFirestore, writeBatch } from "firebase/firestore";
import { ArrowLeft, Copy, Database, Trash2 } from "lucide-react";
import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";
import { BRANDS } from "@/data/brands";
import { SEED_EVENTS } from "@/data/events";
import type { SaleEvent } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { rangeLabel } from "@/lib/dates";
import { useAuth } from "@/lib/use-auth";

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
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const reload = () => setVersion((v) => v + 1);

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
      setMsg(`${label} 완료`);
      reload();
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

  const deleteSamples = () =>
    run("예시 일정 삭제", async () => {
      const batch = writeBatch(db);
      for (const e of events ?? []) if (e.sample) batch.delete(doc(db, "events", e.id));
      await batch.commit();
    });

  const sampleCount = events?.filter((e) => e.sample).length ?? 0;

  return (
    <>
      <section className="flex flex-col gap-3 rounded-xl border bg-surface p-6">
        <h2 className="text-lg font-bold">데이터</h2>
        <p className="text-sm text-muted">
          Firestore 일정 {events?.length ?? "…"}개 (그중 예시 {sampleCount}개). 예시 일정은 화면 확인용이며, 달력 상단에 &quot;예시 데이터&quot; 안내가 표시됩니다.
        </p>
        <div className="flex flex-wrap gap-2">
          <Button onClick={uploadSeed} disabled={busy}>
            <Database /> 브랜드 {BRANDS.length}개 + 예시 일정 {SEED_EVENTS.length}개 업로드
          </Button>
          <Button variant="outline" onClick={deleteSamples} disabled={busy || sampleCount === 0}>
            <Trash2 /> 예시 일정 삭제
          </Button>
        </div>
        {msg && <p className="text-sm">{msg}</p>}
      </section>

      <section className="rounded-xl border bg-surface">
        <h2 className="border-b px-6 py-3 font-bold">일정 목록</h2>
        <ul className="divide-y">
          {events?.map((e) => (
            <li key={e.id} className="flex items-center gap-3 px-6 py-2.5 text-sm">
              <span className="w-40 shrink-0 text-muted">{rangeLabel(e.start, e.end)}</span>
              <span className="min-w-0 flex-1 truncate">{e.title}</span>
              {e.sample && <span className="rounded-full border border-dashed px-2 text-xs text-muted">예시</span>}
              <span className="text-xs text-muted">{e.status === "confirmed" ? "확정" : "예상"}</span>
            </li>
          ))}
          {events?.length === 0 && <li className="px-6 py-6 text-center text-sm text-muted">아직 일정이 없어요.</li>}
        </ul>
      </section>
    </>
  );
}
