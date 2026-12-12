"use client";

import { collection, doc, getDocs, getFirestore, updateDoc, writeBatch } from "firebase/firestore";
import { Check, ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { refreshEvents } from "@/app/admin/actions";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { CATEGORIES } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { rangeLabel } from "@/lib/dates";
import { firebaseApp } from "@/lib/firebase";
import { findNearbyEvents, kstDay, OTHER_BRAND, reportDayOf, type SaleReport } from "@/lib/sale-report";
import { cn } from "@/lib/utils";
import { validateEvent } from "@/lib/validate-event";

const LABEL: Record<SaleReport["status"], [string, string]> = {
  pending: ["검토 대기", "bg-amber-500/15 text-amber-600 dark:text-amber-400"],
  approved: ["승인", "bg-live/15 text-live"],
  rejected: ["거절", "bg-surface-2 text-muted"],
};

/** 사용자 입력 링크: 검색엔진·추천인 정보를 넘기지 않는다 */
const UGC_REL = "noopener noreferrer nofollow ugc";

/** 이용자 세일 제보. 다른 사용자 정보는 uid만 보여 준다 */
export function ReportsTab({ onCount }: { onCount: (n: number) => void }) {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const [items, setItems] = useState<SaleReport[] | null>(null);
  const [events, setEvents] = useState<SaleEvent[]>([]);
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");
  const [showAll, setShowAll] = useState(false);
  const [approving, setApproving] = useState<string | null>(null);
  const [today, setToday] = useState(0);

  useEffect(() => {
    let alive = true;
    Promise.all([getDocs(collection(db, "saleReports")), getDocs(collection(db, "events"))])
      .then(([r, e]) => {
        if (!alive) return;
        const list = r.docs.map((d) => ({ ...(d.data() as SaleReport), id: d.id }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setItems(list);
        setToday(kstDay(Date.now()));
        setEvents(e.docs.map((d) => ({ ...(d.data() as SaleEvent), id: d.id })));
        onCount(list.filter((x) => x.status === "pending").length);
      })
      .catch((e) => alive && setMsg(String(e)));
    return () => {
      alive = false;
    };
  }, [db, version, onCount]);

  // 사용자별 건수 (도배 확인용): 오늘(KST) / 전체 / 거절
  const perUser = useMemo(() => {
    const m = new Map<string, { today: number; total: number; rejected: number }>();
    for (const r of items ?? []) {
      const c = m.get(r.uid) ?? { today: 0, total: 0, rejected: 0 };
      c.total++;
      if (reportDayOf(r.id) === today) c.today++;
      if (r.status === "rejected") c.rejected++;
      m.set(r.uid, c);
    }
    return m;
  }, [items, today]);

  const shown = (items ?? []).filter((r) => showAll || r.status === "pending");

  const reject = async (r: SaleReport) => {
    setMsg("");
    try {
      await updateDoc(doc(db, "saleReports", r.id), { status: "rejected", reviewedAt: new Date().toISOString() });
      setMsg(`"${r.title}" 거절`);
      setVersion((v) => v + 1);
    } catch (e) {
      setMsg(`실패: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        이용자가 제보한 세일이에요. 근거 링크를 직접 열어 확인하고, 아래 &lsquo;가까운 기존 일정&rsquo;과 겹치지 않는지 본 뒤 승인하세요. 승인하면 &lsquo;이용자 제보&rsquo; 근거로 달력에 올라가요.
      </p>
      <label className="flex items-center gap-2 self-start text-sm">
        <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
        처리한 제보도 보기
      </label>
      {msg && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>}
      {items !== null && shown.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted">확인할 제보가 없어요.</p>}
      {shown.map((r) => {
        const count = perUser.get(r.uid);
        return (
          <article key={r.id} className="flex flex-col gap-2 rounded-xl border bg-surface p-4 text-sm">
            <div className="flex flex-wrap items-center gap-2">
              <ReportBrand report={r} />
              <b className="break-all">{r.title}</b>
              <span className="text-muted">{rangeLabel(r.start, r.end)}</span>
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-semibold", LABEL[r.status][1])}>{LABEL[r.status][0]}</span>
            </div>
            <a href={r.sourceUrl} target="_blank" rel={UGC_REL} className="flex min-w-0 items-center gap-1 text-xs text-accent hover:underline">
              <ExternalLink className="size-3.5 shrink-0" /> <span className="truncate">{r.sourceUrl}</span>
            </a>
            {r.note && <blockquote className="rounded-lg bg-surface-2 px-3 py-2 text-xs break-words whitespace-pre-wrap text-muted">{r.note}</blockquote>}
            <p className="text-xs text-muted">
              제보자 <code className="rounded bg-surface-2 px-1 font-mono">{r.uid}</code>
              {count && (
                <span className={cn(count.today >= 3 || count.rejected >= 3 ? "text-danger" : "")}>
                  {" "}
                  · 오늘 {count.today}건 · 전체 {count.total}건{count.rejected ? ` · 거절 ${count.rejected}건` : ""}
                </span>
              )}
              {r.createdAt && ` · ${new Date(r.createdAt.toMillis()).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "short", timeStyle: "short" })}`}
            </p>
            {r.status === "pending" && <Nearby report={r} events={events} />}
            {r.status === "pending" && approving !== r.id && (
              <div className="flex justify-end gap-2">
                <Button variant="outline" size="sm" onClick={() => reject(r)}>
                  <X /> 거절
                </Button>
                <Button size="sm" onClick={() => setApproving(r.id)}>
                  <Check /> 승인…
                </Button>
              </div>
            )}
            {approving === r.id && (
              <ApproveForm
                report={r}
                events={events}
                onCancel={() => setApproving(null)}
                onDone={(text) => {
                  setMsg(text);
                  setApproving(null);
                  setVersion((v) => v + 1);
                }}
              />
            )}
          </article>
        );
      })}
    </section>
  );
}

function ReportBrand({ report }: { report: SaleReport }) {
  const { byId } = useBrands();
  const id = report.approvedBrandId ?? report.brandId;
  if (id === OTHER_BRAND) return <span className="text-xs font-semibold text-muted">기타: {report.brandName}</span>;
  return <span className="text-xs font-semibold text-muted">{byId[id]?.name ?? id}</span>;
}

/** 같은 브랜드에서 기간이 겹치거나 2주 안쪽인 기존 일정 */
function Nearby({ report, events }: { report: SaleReport; events: SaleEvent[] }) {
  if (report.brandId === OTHER_BRAND) {
    return <p className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">목록에 없는 브랜드예요. 승인할 때 브랜드를 골라야 해요 (없으면 &lsquo;사이트 요청&rsquo;으로 먼저 추가).</p>;
  }
  const near = findNearbyEvents(report, events);
  if (near.length === 0) return <p className="text-xs text-live">같은 브랜드에 가까운 기존 일정이 없어요.</p>;
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2 text-xs">
      <p className="mb-1 font-semibold text-amber-600 dark:text-amber-400">가까운 기존 일정 {near.length}개 — 같은 행사인지 확인하세요</p>
      <ul className="flex flex-col gap-0.5">
        {near.slice(0, 5).map((n) => (
          <li key={n.event.id} className={cn(n.sameName && "font-semibold")}>
            {n.event.title} · {rangeLabel(n.event.start, n.event.end)} · {n.overlap ? "기간 겹침" : `${n.gap}일 차이`}
            {n.sameName ? " · 같은 이름" : ""}
            {n.event.hidden ? " · 숨김" : ""}
          </li>
        ))}
      </ul>
    </div>
  );
}

function ApproveForm({
  report,
  events,
  onCancel,
  onDone,
}: {
  report: SaleReport;
  events: SaleEvent[];
  onCancel: () => void;
  onDone: (msg: string) => void;
}) {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const { brands, byId } = useBrands();
  const brandIds = useMemo(() => new Set(brands.map((b) => b.id)), [brands]);
  const [brandId, setBrandId] = useState(byId[report.brandId] ? report.brandId : "");
  const [title, setTitle] = useState(report.title);
  const [start, setStart] = useState(report.start);
  const [end, setEnd] = useState(report.end);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const input = "h-9 rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent [color-scheme:light] dark:[color-scheme:dark]";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs = validateEvent({ brandId, title, start, end, status: "confirmed", summary: "", discount: "", sourceUrl: report.sourceUrl }, brandIds);
    const first = Object.values(errs)[0];
    if (first) return setError(first);
    setBusy(true);
    setError("");
    try {
      const now = new Date().toISOString();
      const ev: Omit<SaleEvent, "id"> = {
        brandId,
        title: title.trim(),
        start,
        end,
        status: "confirmed",
        sourceUrl: report.sourceUrl,
        verifiedAt: now,
        // 운영자가 확인한 일정이라 수집기가 숨기거나 덮어쓰지 않는다. 메모는 사용자 입력이라 공개 일정에 옮기지 않음
        origin: "manual",
        basis: "report",
      };
      const ref = doc(collection(db, "events"));
      const batch = writeBatch(db);
      batch.set(ref, ev);
      batch.update(doc(db, "saleReports", report.id), { status: "approved", eventId: ref.id, approvedBrandId: brandId, reviewedAt: now });
      await batch.commit();
      refreshEvents().catch(() => {});
      onDone(`"${ev.title}" 승인 → 달력에 반영`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-t pt-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <select className={input} value={brandId} onChange={(e) => setBrandId(e.target.value)} aria-label="브랜드">
          <option value="">브랜드 선택</option>
          {CATEGORIES.map((c) => (
            <optgroup key={c.id} label={c.label}>
              {brands
                .filter((b) => b.category === c.id)
                .map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
            </optgroup>
          ))}
        </select>
        <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} aria-label="행사명" maxLength={60} />
        <input type="date" className={input} value={start} onChange={(e) => setStart(e.target.value)} aria-label="시작일" />
        <input type="date" className={input} value={end} min={start || undefined} onChange={(e) => setEnd(e.target.value)} aria-label="종료일" />
      </div>
      {brandId && (brandId !== report.brandId || start !== report.start || end !== report.end || title !== report.title) && (
        <Nearby report={{ ...report, brandId, title, start, end }} events={events} />
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "저장 중…" : "확정 일정으로 등록"}
        </Button>
      </div>
    </form>
  );
}
