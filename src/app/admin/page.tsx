"use client";

import { collection, doc, getDoc, getDocs, getFirestore } from "firebase/firestore";
import { ArrowLeft, Copy } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { CandidatesTab } from "@/components/admin/candidates-tab";
import { DiagnosticsTab, type RunInfo } from "@/components/admin/diagnostics-tab";
import { EventsTab } from "@/components/admin/events-tab";
import { ReportsTab } from "@/components/admin/reports-tab";
import { RequestsTab } from "@/components/admin/requests-tab";
import { SourcesTab } from "@/components/admin/sources-tab";
import { BrandsProvider } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { UserMenu } from "@/components/user-menu";
import { BRANDS } from "@/data/brands";
import type { Brand } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { useAuth } from "@/lib/use-auth";
import { cn } from "@/lib/utils";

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
        <AdminShell />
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


type Tab = "events" | "candidates" | "reports" | "sources" | "diagnostics" | "requests";

type LastRun = RunInfo;

function AdminShell() {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const [tab, setTab] = useState<Tab>("events");
  const [brands, setBrands] = useState<Brand[]>(BRANDS);
  const [pending, setPending] = useState<number | null>(null);
  const [lastRun, setLastRun] = useState<LastRun | null>(null);
  const onCount = useCallback((n: number) => setPending(n), []);
  const [reportsPending, setReportsPending] = useState<number | null>(null);
  const onReportCount = useCallback((n: number) => setReportsPending(n), []);

  useEffect(() => {
    let alive = true;
    getDocs(collection(db, "brands"))
      .then((s) => {
        if (!alive) return;
        const merged = new Map(BRANDS.map((b) => [b.id, b]));
        for (const d of s.docs) merged.set(d.id, { ...(d.data() as Omit<Brand, "id">), id: d.id });
        setBrands([...merged.values()]);
      })
      .catch(() => {});
    getDoc(doc(db, "meta", "lastRun"))
      .then((d) => alive && d.exists() && setLastRun(d.data() as LastRun))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [db, tab]);

  const tabs: [Tab, string][] = [
    ["events", "일정"],
    ["candidates", `승인 대기${pending ? ` ${pending}` : ""}`],
    ["reports", `제보${reportsPending ? ` ${reportsPending}` : ""}`],
    ["sources", "감시 사이트"],
    ["diagnostics", "수집 진단"],
    ["requests", "사이트 요청"],
  ];

  return (
    <BrandsProvider brands={brands}>
      {lastRun && (
        <p className="rounded-xl border px-4 py-2.5 text-xs text-muted">
          🤖 마지막 자동 수집 {new Date(lastRun.at).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" })} · 새 일정{" "}
          {lastRun.created.length} · 확정 {lastRun.confirmed.length} · 날짜 정정 {lastRun.corrected?.length ?? 0} · 예상 {lastRun.predicted?.length ?? 0} · 승인 대기 +{lastRun.candidates} · 오류{" "}
          {lastRun.sources.filter((s) => s.status.startsWith("error") || s.status === "robots-blocked" || s.status === "blocked" || s.status === "empty").length}
        </p>
      )}
      <nav className="flex gap-1 overflow-x-auto rounded-xl border bg-surface p-1" role="tablist">
        {tabs.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            onClick={() => setTab(id)}
            className={cn(
              "flex-1 rounded-lg px-3 py-2 text-sm font-medium whitespace-nowrap",
              tab === id ? "bg-foreground text-background" : "text-muted hover:text-foreground",
            )}
          >
            {label}
          </button>
        ))}
      </nav>
      {tab === "events" && <EventsTab />}
      {tab === "candidates" && <CandidatesTab onCount={onCount} />}
      {tab === "reports" && <ReportsTab onCount={onReportCount} />}
      {tab === "sources" && <SourcesTab />}
      {tab === "diagnostics" && <DiagnosticsTab lastRun={lastRun} />}
      {tab === "requests" && <RequestsTab />}
    </BrandsProvider>
  );
}
