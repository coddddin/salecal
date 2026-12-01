"use client";

import { addDoc, collection, deleteDoc, doc, getDocs, getFirestore, updateDoc, writeBatch } from "firebase/firestore";
import { ExternalLink, ListPlus, Pencil, Plus, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { DEFAULT_SOURCES } from "@/data/sources";
import type { Source } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const WORKFLOW_URL = "https://github.com/coddddin/salecal/actions/workflows/crawl.yml";

function ago(iso?: string) {
  if (!iso) return "아직 안 함";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
}

export function SourcesTab() {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const { brands, byId } = useBrands();
  const [items, setItems] = useState<Source[] | null>(null);
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");
  const [editing, setEditing] = useState<Source | "new" | null>(null);

  useEffect(() => {
    let alive = true;
    getDocs(collection(db, "sources"))
      .then((s) => alive && setItems(s.docs.map((d) => ({ ...(d.data() as Source), id: d.id })).sort((a, b) => Number(b.enabled) - Number(a.enabled))))
      .catch((e) => alive && setMsg(String(e)));
    return () => {
      alive = false;
    };
  }, [db, version]);

  const run = async (label: string, fn: () => Promise<unknown>) => {
    setMsg("");
    try {
      await fn();
      setMsg(`${label} 완료`);
      setVersion((v) => v + 1);
    } catch (e) {
      setMsg(`${label} 실패: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  const createDefaults = () =>
    run("기본 감시 목록 만들기", async () => {
      const have = new Set(items?.map((s) => s.url));
      const batch = writeBatch(db);
      for (const s of DEFAULT_SOURCES) if (!have.has(s.url)) batch.set(doc(collection(db, "sources")), s);
      await batch.commit();
    });

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm text-muted">
          수집기가 매일 09시·18시에 아래 페이지를 확인해요.{" "}
          <a href={WORKFLOW_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
            지금 실행 / 실행 기록 →
          </a>
        </p>
        {items?.length === 0 && (
          <Button variant="outline" onClick={createDefaults}>
            <ListPlus /> 기본 목록 만들기
          </Button>
        )}
        <Button onClick={() => setEditing("new")}>
          <Plus /> 페이지 추가
        </Button>
      </div>
      <p className="rounded-lg border border-dashed px-3 py-2 text-xs text-muted">
        <b className="text-foreground">공식 출처</b>로 표시한 페이지에서 찾은 세일만 자동으로 달력에 올라가고, 나머지는 &lsquo;승인 대기&rsquo;로 가요. 홈페이지보다 <b className="text-foreground">이벤트·공지 목록 페이지</b>를 넣어야 정확해요.
      </p>
      {msg && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>}

      {editing && (
        <SourceForm
          initial={editing === "new" ? null : editing}
          brands={brands.map((b) => ({ id: b.id, name: b.name }))}
          onCancel={() => setEditing(null)}
          onSave={(data) =>
            run(editing === "new" ? "페이지 추가" : "수정", async () => {
              if (editing === "new") await addDoc(collection(db, "sources"), data);
              else await updateDoc(doc(db, "sources", editing.id), { ...data, lastHash: "" });
              setEditing(null);
            })
          }
        />
      )}

      <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
        {items?.map((s) => (
          <li key={s.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm", !s.enabled && "opacity-60")}>
            <label className="flex items-center gap-2" title="감시 켜기/끄기">
              <input
                type="checkbox"
                className="size-4 accent-[var(--accent)]"
                checked={s.enabled}
                onChange={(e) => run(e.target.checked ? "감시 켬" : "감시 끔", () => updateDoc(doc(db, "sources", s.id), { enabled: e.target.checked }))}
              />
              <b className="w-20 truncate">{byId[s.brandId]?.name ?? s.brandId}</b>
            </label>
            <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1 text-xs text-muted hover:text-foreground">
              <span className="truncate">{s.url}</span>
              <ExternalLink className="size-3 shrink-0" />
            </a>
            {s.official && <span className="rounded-full bg-live/15 px-2 py-0.5 text-[11px] font-semibold text-live">공식</span>}
            <span className={cn("w-full text-xs sm:w-auto", s.lastError ? "text-rose-500" : "text-muted")}>
              {s.lastError ? `오류: ${s.lastError}` : `확인 ${ago(s.lastCheckedAt)}`}
            </span>
            <span className="ml-auto flex">
              <Button variant="ghost" size="icon" onClick={() => setEditing(s)} aria-label="수정">
                <Pencil />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label="삭제"
                onClick={() => confirm("이 감시 페이지를 삭제할까요?") && run("삭제", () => deleteDoc(doc(db, "sources", s.id)))}
              >
                <Trash2 />
              </Button>
            </span>
          </li>
        ))}
        {items?.length === 0 && <li className="p-8 text-center text-sm text-muted">감시 중인 페이지가 없어요. &lsquo;기본 목록 만들기&rsquo;부터 눌러 보세요.</li>}
      </ul>
    </section>
  );
}

function SourceForm({
  initial,
  brands,
  onSave,
  onCancel,
}: {
  initial: Source | null;
  brands: { id: string; name: string }[];
  onSave: (d: Omit<Source, "id">) => void;
  onCancel: () => void;
}) {
  const [brandId, setBrandId] = useState(initial?.brandId ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [selector, setSelector] = useState(initial?.selector ?? "");
  const [official, setOfficial] = useState(initial?.official ?? true);
  const [error, setError] = useState("");
  const input = "h-9 rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent";

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        try {
          if (!brandId) throw new Error("브랜드를 골라 주세요.");
          const u = new URL(url.trim());
          if (!/^https?:$/.test(u.protocol)) throw new Error();
        } catch (err) {
          return setError(err instanceof Error && err.message ? err.message : "http(s) 주소를 넣어 주세요.");
        }
        onSave({ brandId, url: url.trim(), official, enabled: initial?.enabled ?? true, ...(selector.trim() ? { selector: selector.trim() } : {}) });
      }}
    >
      <b>{initial ? "감시 페이지 수정" : "감시 페이지 추가"}</b>
      <div className="grid gap-2 sm:grid-cols-[10rem_1fr]">
        <select className={input} value={brandId} onChange={(e) => setBrandId(e.target.value)} aria-label="브랜드">
          <option value="">브랜드 선택</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="이벤트·공지 목록 페이지 https://" aria-label="페이지 주소" />
      </div>
      <input className={input} value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="감시할 영역 CSS 선택자 (선택, 예: .event-list)" aria-label="CSS 선택자" />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={official} onChange={(e) => setOfficial(e.target.checked)} />
        공식 출처 (여기서 찾은 세일은 자동으로 달력에 등록)
      </label>
      {error && <p className="text-sm text-rose-500">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit">저장</Button>
      </div>
    </form>
  );
}
