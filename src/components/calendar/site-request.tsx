"use client";

import { collection, doc, getDoc, getDocs, getFirestore, increment, arrayUnion, limit, orderBy, query, setDoc, updateDoc } from "firebase/firestore";
import { Plus, ThumbsUp } from "lucide-react";
import { useEffect, useState } from "react";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import type { SiteRequest } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { normalizeSiteUrl } from "@/lib/site-url";
import { signInWithGoogle, useAuth } from "@/lib/use-auth";
import { cn } from "@/lib/utils";

const STATUS: Record<SiteRequest["status"], string> = {
  pending: "검토 대기",
  ready: "수집 가능 확인",
  failed: "수집 어려움",
  approved: "추가됨",
  rejected: "보류",
};

export function SiteRequestButton() {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="mx-2 flex items-center gap-2 rounded-xl border border-dashed p-3 text-left text-xs text-muted hover:border-accent hover:text-foreground"
      >
        <Plus className="size-4 shrink-0 text-accent" />
        <span>
          <b className="block text-sm text-foreground">사이트 추가 요청</b>
          원하는 쇼핑몰을 알려주세요
        </span>
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>{open && <SiteRequestPanel />}</SheetContent>
      </Sheet>
    </>
  );
}

function SiteRequestPanel() {
  const { user } = useAuth();
  const { brands } = useBrands();
  const [input, setInput] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState<SiteRequest[] | null>(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    const app = firebaseApp();
    if (!app) return;
    let alive = true;
    getDocs(query(collection(getFirestore(app), "siteRequests"), orderBy("votes", "desc"), limit(15)))
      .then((s) => alive && setList(s.docs.map((d) => ({ ...(d.data() as SiteRequest), id: d.id }))))
      .catch(() => alive && setList([]));
    return () => {
      alive = false;
    };
  }, [version]);

  const vote = async (host: string, url: string) => {
    if (!user) return signInWithGoogle();
    const db = getFirestore(firebaseApp()!);
    const ref = doc(db, "siteRequests", host);
    const snap = await getDoc(ref);
    if (!snap.exists()) {
      await setDoc(ref, { url, host, voters: [user.uid], votes: 1, status: "pending", createdAt: new Date().toISOString() });
      return "요청했어요! 다음 수집 때 자동으로 시험해 볼게요.";
    }
    const data = snap.data() as SiteRequest;
    if (data.voters.includes(user.uid)) return "이미 요청한 사이트예요.";
    await updateDoc(ref, { voters: arrayUnion(user.uid), votes: increment(1) });
    return `함께 요청했어요. 지금 ${data.votes + 1}명이 원하고 있어요.`;
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const r = normalizeSiteUrl(input);
    if ("error" in r) return setMsg({ ok: false, text: r.error });
    const known = brands.find((b) => {
      try {
        return new URL(b.url).hostname.replace(/^www\./, "") === r.host;
      } catch {
        return false;
      }
    });
    if (known) return setMsg({ ok: false, text: `${known.name}은(는) 이미 달력에 있어요.` });
    setBusy(true);
    setMsg(null);
    try {
      const text = await vote(r.host, r.url);
      if (text) {
        setMsg({ ok: true, text });
        setInput("");
        setVersion((v) => v + 1);
      }
    } catch (err) {
      setMsg({ ok: false, text: `요청 실패: ${err instanceof Error ? err.message : String(err)}` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-5">
      <div>
        <SheetTitle className="text-xl font-bold">사이트 추가 요청</SheetTitle>
        <SheetDescription className="mt-1 text-sm text-muted">
          요청이 들어오면 수집기가 자동으로 세일 공지를 찾아보고, 확인 후 달력에 추가해요.
        </SheetDescription>
      </div>

      <form onSubmit={submit} className="flex flex-col gap-2">
        <div className="flex gap-2">
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="예: musinsa.com"
            inputMode="url"
            className="h-10 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent"
            aria-label="사이트 주소"
          />
          <Button type="submit" disabled={busy}>
            {user ? "요청" : "로그인 후 요청"}
          </Button>
        </div>
        {msg && <p className={cn("text-sm", msg.ok ? "text-live" : "text-rose-500")}>{msg.text}</p>}
      </form>

      <section>
        <h3 className="mb-2 text-sm font-semibold">많이 요청된 사이트</h3>
        {list === null ? (
          <p className="text-sm text-muted">불러오는 중…</p>
        ) : list.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted">아직 요청이 없어요. 첫 요청을 남겨 주세요!</p>
        ) : (
          <ul className="flex flex-col gap-1.5">
            {list.map((r) => {
              const mine = user ? r.voters.includes(user.uid) : false;
              return (
                <li key={r.id} className="flex items-center gap-3 rounded-lg border bg-surface px-3 py-2 text-sm">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{r.host}</span>
                    <span className="text-xs text-muted">{STATUS[r.status]}</span>
                  </span>
                  <Button
                    variant={mine ? "ghost" : "outline"}
                    size="sm"
                    disabled={mine || busy || r.status === "approved" || r.status === "rejected"}
                    onClick={async () => {
                      setBusy(true);
                      try {
                        const text = await vote(r.host, r.url);
                        if (text) setMsg({ ok: true, text });
                        setVersion((v) => v + 1);
                      } catch (err) {
                        setMsg({ ok: false, text: `실패: ${err instanceof Error ? err.message : String(err)}` });
                      } finally {
                        setBusy(false);
                      }
                    }}
                    aria-label={`${r.host} 나도 원해요`}
                  >
                    <ThumbsUp /> {r.votes}
                  </Button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}
