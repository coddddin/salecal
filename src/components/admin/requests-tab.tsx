"use client";

import {
  collection,
  doc,
  getDocs,
  getFirestore,
  orderBy,
  query,
  updateDoc,
  writeBatch,
} from "firebase/firestore";
import { Check, ExternalLink, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { refreshEvents } from "@/app/admin/actions";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { CATEGORIES } from "@/data/brands";
import type { CategoryId, SiteRequest } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const LABEL: Record<SiteRequest["status"], [string, string]> = {
  pending: ["시험 대기", "bg-surface-2 text-muted"],
  ready: ["수집 가능", "bg-live/15 text-live"],
  failed: [
    "일정 못 찾음",
    "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  ],
  approved: ["추가됨", "bg-accent/15 text-accent"],
  rejected: ["거절", "bg-surface-2 text-muted"],
};

export function RequestsTab() {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const [items, setItems] = useState<SiteRequest[] | null>(null);
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");
  const [approving, setApproving] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    getDocs(query(collection(db, "siteRequests"), orderBy("votes", "desc")))
      .then(
        (s) =>
          alive &&
          setItems(
            s.docs.map((d) => ({ ...(d.data() as SiteRequest), id: d.id })),
          ),
      )
      .catch((e) => alive && setMsg(String(e)));
    return () => {
      alive = false;
    };
  }, [db, version]);

  const done = (text: string) => {
    setMsg(text);
    setApproving(null);
    setVersion((v) => v + 1);
  };

  return (
    <section className="flex flex-col gap-3">
      <p className="text-sm text-muted">
        사용자가 요청한 사이트예요. 수집기가 다음 실행 때 자동으로 홈페이지와
        이벤트 페이지를 시험해 보고 결과를 남겨요. 승인하면 브랜드와 감시
        페이지가 함께 만들어져요.
      </p>
      {msg && (
        <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>
      )}
      {items?.length === 0 && (
        <p className="rounded-xl border border-dashed p-8 text-center text-sm text-muted">
          아직 요청이 없어요.
        </p>
      )}
      {items?.map((r) => (
        <article
          key={r.id}
          className="flex flex-col gap-2 rounded-xl border bg-surface p-4 text-sm"
        >
          <div className="flex flex-wrap items-center gap-2">
            <a
              href={r.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-center gap-1 font-bold hover:underline"
            >
              {r.host} <ExternalLink className="size-3.5" />
            </a>
            <span className="text-muted">👍 {r.votes}</span>
            <span
              className={cn(
                "ml-auto rounded-full px-2 py-0.5 text-xs font-semibold",
                LABEL[r.status][1],
              )}
            >
              {LABEL[r.status][0]}
            </span>
          </div>
          {r.test && (
            <div className="rounded-lg bg-surface-2 px-3 py-2 text-xs text-muted">
              {r.test.error && <p className="text-rose-500">{r.test.error}</p>}
              {r.test.pages.map((p) => (
                <p key={p.url} className="truncate">
                  {p.found > 0 ? "✅" : "·"} {p.url} — 일정 {p.found}개
                  {p.sample ? ` (예: ${p.sample})` : ""}
                </p>
              ))}
            </div>
          )}
          {r.status !== "approved" &&
            r.status !== "rejected" &&
            approving !== r.id && (
              <div className="flex justify-end gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() =>
                    updateDoc(doc(db, "siteRequests", r.id), {
                      status: "rejected",
                    }).then(() => done(`${r.host} 거절`))
                  }
                >
                  <X /> 거절
                </Button>
                <Button size="sm" onClick={() => setApproving(r.id)}>
                  <Check /> 승인…
                </Button>
              </div>
            )}
          {approving === r.id && (
            <ApproveForm
              req={r}
              onCancel={() => setApproving(null)}
              onDone={done}
            />
          )}
        </article>
      ))}
    </section>
  );
}

function ApproveForm({
  req,
  onCancel,
  onDone,
}: {
  req: SiteRequest;
  onCancel: () => void;
  onDone: (msg: string) => void;
}) {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const { byId } = useBrands();
  const bestPage = req.test?.pages.find((p) => p.found > 0)?.url ?? req.url;
  const [name, setName] = useState(req.host.split(".")[0]);
  const [category, setCategory] = useState<CategoryId>("marketplace");
  const [page, setPage] = useState(bestPage);
  const [official, setOfficial] = useState(true);
  const hasPage = Boolean(req.test?.pages.some((p) => p.found > 0));
  const [method, setMethod] = useState<"page" | "news">(
    hasPage ? "page" : "news",
  );
  const [query, setQuery] = useState("");
  const [error, setError] = useState("");
  const brandId = req.host.replace(/[^a-z0-9]+/g, "-");
  const input =
    "h-9 rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent";

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return setError("브랜드 이름을 넣어 주세요.");
    if (byId[brandId]) return setError("이미 같은 브랜드가 있어요.");
    if (method === "news" && query.trim().length < 2)
      return setError("뉴스 검색어를 넣어 주세요. (예: 대표 세일 이름)");
    try {
      const batch = writeBatch(db);
      batch.set(doc(db, "brands", brandId), {
        name: name.trim(),
        category,
        url: req.url,
      });
      batch.set(
        doc(collection(db, "sources")),
        method === "news"
          ? {
              brandId,
              kind: "news",
              url: req.url,
              query: query.trim(),
              eventName: query.trim(),
              official: false,
              enabled: true,
            }
          : { brandId, kind: "page", url: page, official, enabled: true },
      );
      batch.update(doc(db, "siteRequests", req.id), { status: "approved" });
      await batch.commit();
      refreshEvents().catch(() => {});
      onDone(`${name} 추가 완료. 다음 수집부터 일정을 가져와요.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-2 border-t pt-3">
      <div className="grid gap-2 sm:grid-cols-2">
        <input
          className={input}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="달력에 보일 이름 (예: 무신사)"
          aria-label="브랜드 이름"
        />
        <select
          className={input}
          value={category}
          onChange={(e) => setCategory(e.target.value as CategoryId)}
          aria-label="카테고리"
        >
          {CATEGORIES.map((c) => (
            <option key={c.id} value={c.id}>
              {c.label}
            </option>
          ))}
        </select>
      </div>
      <div role="group" aria-label="수집 방법" className="flex gap-2">
        {(["page", "news"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={method === k}
            onClick={() => setMethod(k)}
            className={cn(
              "rounded-lg border px-3 py-1.5 text-xs",
              method === k
                ? "border-accent bg-accent/10 font-semibold"
                : "text-muted",
            )}
          >
            {k === "page" ? "공지 페이지 감시" : "뉴스 검색"}
          </button>
        ))}
      </div>
      {method === "news" ? (
        <input
          className={input}
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="뉴스 검색어 = 대표 세일 이름 (예: 무진장)"
          aria-label="뉴스 검색어"
        />
      ) : (
        <select
          className={input}
          value={page}
          onChange={(e) => setPage(e.target.value)}
          aria-label="감시할 페이지"
        >
          {[req.url, ...(req.test?.pages.map((p) => p.url) ?? [])]
            .filter((u, i, a) => a.indexOf(u) === i)
            .map((u) => (
              <option key={u} value={u}>
                감시 페이지: {u}
              </option>
            ))}
        </select>
      )}
      {method === "page" && (
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            className="size-4 accent-[var(--accent)]"
            checked={official}
            onChange={(e) => setOfficial(e.target.checked)}
          />
          공식 출처 (자동 등록 허용)
        </label>
      )}
      {error && <p className="text-sm text-rose-500">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit" size="sm">
          브랜드 + 감시 페이지 만들기
        </Button>
      </div>
    </form>
  );
}
