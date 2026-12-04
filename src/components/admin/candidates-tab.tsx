"use client";

import { addDoc, collection, doc, getDocs, getFirestore, query, updateDoc, where, writeBatch } from "firebase/firestore";
import { Check, ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { refreshEvents } from "@/app/admin/actions";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import type { Candidate, SaleEvent } from "@/data/types";
import { rangeLabel } from "@/lib/dates";
import { firebaseApp } from "@/lib/firebase";

/** 수집기가 자동 등록하기엔 애매하다고 본 후보들 */
export function CandidatesTab({ onCount }: { onCount: (n: number) => void }) {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const { byId } = useBrands();
  const [items, setItems] = useState<Candidate[] | null>(null);
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    getDocs(query(collection(db, "candidates"), where("status", "==", "pending")))
      .then((s) => {
        if (!alive) return;
        const list = s.docs.map((d) => ({ ...(d.data() as Candidate), id: d.id })).sort((a, b) => a.start.localeCompare(b.start));
        setItems(list);
        onCount(list.length);
      })
      .catch((e) => alive && setMsg(String(e)));
    return () => {
      alive = false;
    };
  }, [db, version, onCount]);

  const act = async (c: Candidate, approve: boolean) => {
    setBusy(true);
    setMsg("");
    try {
      if (approve) {
        const now = new Date().toISOString();
        if (c.relatedEventId) {
          // 기존(예상) 일정을 이 내용으로 확정
          const batch = writeBatch(db);
          batch.update(doc(db, "events", c.relatedEventId), {
            title: c.title,
            start: c.start,
            end: c.end,
            status: "confirmed",
            sourceUrl: c.sourceUrl,
            verifiedAt: now,
            sample: false,
          });
          batch.update(doc(db, "candidates", c.id), { status: "approved" });
          await batch.commit();
        } else {
          const e: Omit<SaleEvent, "id"> = {
            brandId: c.brandId,
            title: c.title,
            start: c.start,
            end: c.end,
            status: "confirmed",
            sourceUrl: c.sourceUrl,
            verifiedAt: now,
            origin: "auto",
            summary: c.snippet.slice(0, 120),
          };
          await addDoc(collection(db, "events"), e);
          await updateDoc(doc(db, "candidates", c.id), { status: "approved" });
        }
        refreshEvents().catch(() => {});
        setMsg(`"${c.title}" 승인 → 달력에 반영`);
      } else {
        await updateDoc(doc(db, "candidates", c.id), { status: "rejected" });
        setMsg(`"${c.title}" 거절`);
      }
      setVersion((v) => v + 1);
    } catch (e) {
      setMsg(`실패: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        수집기가 찾았지만 자동으로 올리기엔 애매한 일정이에요. 원문을 확인하고 승인하면 확정 일정으로 달력에 올라가요. 제목이나 날짜를 고치려면 승인 후 &lsquo;일정&rsquo; 탭에서 수정하세요.
      </p>
      {msg && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>}
      {items?.length === 0 && <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted">확인할 후보가 없어요.</p>}
      {items?.map((c) => (
        <article key={c.id} className="flex flex-col gap-2 rounded-xl border bg-surface p-4">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="text-xs font-semibold text-muted">{byId[c.brandId]?.name ?? c.brandId}</span>
            {c.reason.startsWith("새 행사 발견") && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent" title="감시하지 않던 행사 이름을 기사에서 찾았어요">
                NEW
              </span>
            )}
            <b>{c.title}</b>
            <span className="text-muted">{rangeLabel(c.start, c.end)}</span>
            <span className="ml-auto rounded-full bg-amber-500/15 px-2 py-0.5 text-xs text-amber-600 dark:text-amber-400">{c.reason}</span>
          </div>
          <blockquote className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">{c.snippet}</blockquote>
          <div className="flex flex-wrap items-center gap-2">
            <a href={c.sourceUrl} target="_blank" rel="noopener noreferrer" className="mr-auto flex items-center gap-1 text-xs text-accent hover:underline">
              <ExternalLink className="size-3.5" /> 원문 보기
            </a>
            <Button variant="outline" size="sm" disabled={busy} onClick={() => act(c, false)}>
              <X /> 거절
            </Button>
            <Button size="sm" disabled={busy} onClick={() => act(c, true)}>
              <Check /> {c.relatedEventId ? "기존 일정 확정" : "승인"}
            </Button>
          </div>
        </article>
      ))}
    </section>
  );
}
