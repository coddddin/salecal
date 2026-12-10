"use client";

import { addDoc, collection, deleteDoc, doc, getDocs, getFirestore, updateDoc, writeBatch } from "firebase/firestore";
import { ExternalLink, ListPlus, MessagesSquare, Newspaper, Pencil, Plus, Sparkles, Trash2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBrands } from "@/components/brands-context";
import { Button } from "@/components/ui/button";
import { COMMUNITY_BRAND_ID, DEFAULT_PATTERNS, DEFAULT_SOURCES, discoverQuery } from "@/data/sources";
import type { Pattern, Source } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const WORKFLOW_URL = "https://github.com/coddddin/salecal/actions/workflows/crawl.yml";
const input = "h-9 rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent";

export function ago(iso?: string) {
  if (!iso) return "아직 안 함";
  const m = Math.round((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.round(m / 60)}시간 전`;
  return `${Math.round(m / 1440)}일 전`;
}

/** 목록 불러오기 + 작업 실행 후 다시 불러오기 */
function useCollection<T>(name: string) {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const [items, setItems] = useState<T[] | null>(null);
  const [version, setVersion] = useState(0);
  const [msg, setMsg] = useState("");
  useEffect(() => {
    let alive = true;
    getDocs(collection(db, name))
      .then((s) => alive && setItems(s.docs.map((d) => ({ ...(d.data() as T), id: d.id }))))
      .catch((e) => alive && setMsg(String(e)));
    return () => {
      alive = false;
    };
  }, [db, name, version]);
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
  return { db, items, msg, run };
}

export function SourcesTab() {
  const { db, items, msg, run } = useCollection<Source>("sources");
  const { brands, byId } = useBrands();
  const [editing, setEditing] = useState<Source | "new" | null>(null);
  const sorted = items?.slice().sort((a, b) => Number(b.enabled) - Number(a.enabled) || a.brandId.localeCompare(b.brandId));

  const createDefaults = () =>
    run("기본 감시 목록 만들기", async () => {
      const key = (s: Omit<Source, "id">) => `${s.kind ?? "page"}|${s.brandId}|${s.query ?? s.url}`;
      const have = new Set(items?.map(key));
      const batch = writeBatch(db);
      for (const s of DEFAULT_SOURCES) if (!have.has(key(s))) batch.set(doc(collection(db, "sources")), s);
      await batch.commit();
    });

  return (
    <div className="flex flex-col gap-8">
      <section className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-sm text-muted">
            매일 09시·18시에 자동으로 확인해요.{" "}
            <a href={WORKFLOW_URL} target="_blank" rel="noopener noreferrer" className="text-accent hover:underline">
              지금 실행 / 실행 기록 →
            </a>
          </p>
          <Button variant="outline" onClick={createDefaults}>
            <ListPlus /> 기본 목록 채우기
          </Button>
          <Button onClick={() => setEditing("new")}>
            <Plus /> 추가
          </Button>
        </div>
        <div className="rounded-lg border border-dashed px-3 py-2 text-xs leading-relaxed text-muted">
          <b className="text-foreground">공지 페이지</b>: &lsquo;공식 출처&rsquo;면 찾은 세일을 바로 등록해요. 홈페이지보다 이벤트·공지 목록 페이지가 정확해요.
          <br />
          <b className="text-foreground">뉴스 검색</b>: 최근 30일 기사 제목에 검색어가 있는 것만 보고, 서로 다른 언론사 2곳 이상이 같은 날짜를 보도하면 등록해요.
          <br />
          <b className="text-foreground">새 행사 찾기</b>: 브랜드 이름으로 기사를 찾아 따옴표 속 새 행사 이름(예: &lsquo;월첫세일&rsquo;)을 뽑아요. 언론 2곳 이상이면 등록하고 그 이름을 감시하는 뉴스 검색을
          추가하며, 아니면 &lsquo;승인 대기&rsquo;로 보내요.
        </div>
        {msg && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>}

        {editing && (
          <SourceForm
            initial={editing === "new" ? null : editing}
            brands={brands.map((b) => ({ id: b.id, name: b.name, url: b.url }))}
            onCancel={() => setEditing(null)}
            onSave={(data) =>
              run(editing === "new" ? "추가" : "수정", async () => {
                if (editing === "new") await addDoc(collection(db, "sources"), data);
                else await updateDoc(doc(db, "sources", editing.id), { ...data, lastHash: "" });
                setEditing(null);
              })
            }
          />
        )}

        <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
          {sorted?.map((s) => (
            <li key={s.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm", !s.enabled && "opacity-60")}>
              <label className="flex items-center gap-2" title="감시 켜기/끄기">
                <input
                  type="checkbox"
                  className="size-4 accent-[var(--accent)]"
                  checked={s.enabled}
                  onChange={(e) => run(e.target.checked ? "감시 켬" : "감시 끔", () => updateDoc(doc(db, "sources", s.id), { enabled: e.target.checked }))}
                />
                <b className="w-20 truncate">{s.kind === "community" ? "커뮤니티" : (byId[s.brandId]?.name ?? s.brandId)}</b>
              </label>
              {s.kind === "community" ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs hover:text-foreground">
                  <MessagesSquare className="size-3.5 shrink-0 text-muted" />
                  <span className="shrink-0">단서</span>
                  <b className="shrink-0">{s.site}</b>
                  <span className="truncate text-muted">{s.url}</span>
                </a>
              ) : s.kind === "news" ? (
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
                  <Newspaper className="size-3.5 shrink-0 text-muted" />
                  뉴스 검색 <b>&ldquo;{s.query}&rdquo;</b>
                </span>
              ) : s.kind === "discover" ? (
                <span className="flex min-w-0 flex-1 items-center gap-1.5 text-xs">
                  <Sparkles className="size-3.5 shrink-0 text-muted" />
                  새 행사 찾기 <b>&ldquo;{s.query}&rdquo;</b>
                </span>
              ) : s.kind === "listing" ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs hover:text-foreground">
                  <span className="shrink-0">기획전 목록</span>
                  <span className="truncate text-muted">{s.url}</span>
                </a>
              ) : s.kind === "rss" || s.follow ? (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1.5 text-xs hover:text-foreground">
                  <span className="shrink-0">{s.kind === "rss" ? "RSS" : "뉴스룸"}</span>
                  <b className="shrink-0">&ldquo;{s.query}&rdquo;</b>
                  <span className="truncate text-muted">{s.url}</span>
                </a>
              ) : (
                <a href={s.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 flex-1 items-center gap-1 text-xs text-muted hover:text-foreground">
                  <span className="truncate">{s.url}</span>
                  <ExternalLink className="size-3 shrink-0" />
                </a>
              )}
              {s.render && <span className="rounded-full bg-surface-2 px-2 py-0.5 text-[11px] text-muted">브라우저</span>}
              {s.kind !== "news" && s.kind !== "discover" && s.kind !== "community" && s.official && (
                <span className="rounded-full bg-live/15 px-2 py-0.5 text-[11px] font-semibold text-live">공식</span>
              )}
              {s.note && <span className="w-full text-xs text-muted">메모: {s.note}</span>}
              <span className={cn("w-full text-xs", s.lastError ? "text-danger" : "text-muted")}>
                {s.lastError ? s.lastError : `확인 ${ago(s.lastCheckedAt)}${s.lastResult ? ` · ${s.lastResult}` : ""}`}
              </span>
              <span className="ml-auto flex">
                <Button variant="ghost" size="icon" onClick={() => setEditing(s)} aria-label="수정">
                  <Pencil />
                </Button>
                <Button variant="ghost" size="icon" aria-label="삭제" onClick={() => confirm("삭제할까요?") && run("삭제", () => deleteDoc(doc(db, "sources", s.id)))}>
                  <Trash2 />
                </Button>
              </span>
            </li>
          ))}
          {items?.length === 0 && <li className="p-8 text-center text-sm text-muted">감시 대상이 없어요. &lsquo;기본 목록 채우기&rsquo;를 눌러 보세요.</li>}
        </ul>
      </section>

      <PatternsSection />
    </div>
  );
}

function SourceForm({
  initial,
  brands,
  onSave,
  onCancel,
}: {
  initial: Source | null;
  brands: { id: string; name: string; url: string }[];
  onSave: (d: Omit<Source, "id">) => void;
  onCancel: () => void;
}) {
  const [kind, setKind] = useState<NonNullable<Source["kind"]>>(initial?.kind ?? "page");
  const [follow, setFollow] = useState(initial?.follow ?? false);
  const [brandId, setBrandId] = useState(initial?.brandId ?? "");
  const [url, setUrl] = useState(initial?.url ?? "");
  const [selector, setSelector] = useState(initial?.selector ?? "");
  const [official, setOfficial] = useState(initial?.official ?? true);
  const [render, setRender] = useState(initial?.render ?? false);
  const [query, setQuery] = useState(initial?.query ?? "");
  const [eventName, setEventName] = useState(initial?.eventName ?? "");
  const [site, setSite] = useState(initial?.site ?? "");
  const [postPattern, setPostPattern] = useState(initial?.postPattern ?? "");
  const [cardSelector, setCardSelector] = useState(initial?.cardSelector ?? "");
  const [error, setError] = useState("");

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (kind === "community") {
      // 커뮤니티는 특정 브랜드가 아니라 글 제목에서 브랜드를 찾는다
      try {
        const u = new URL(url.trim());
        if (!/^https?:$/.test(u.protocol)) throw new Error();
      } catch {
        return setError("http(s) 주소를 넣어 주세요.");
      }
      if (!site.trim()) return setError("사이트 이름을 넣어 주세요. (예: 뽐뿌)");
      if (postPattern.trim()) {
        try {
          new RegExp(postPattern.trim());
        } catch {
          return setError("글 주소 모양(정규식)이 올바르지 않아요.");
        }
      }
      return onSave({
        brandId: COMMUNITY_BRAND_ID,
        enabled: initial?.enabled ?? true,
        kind,
        url: url.trim(),
        site: site.trim(),
        official: false,
        ...(postPattern.trim() ? { postPattern: postPattern.trim() } : {}),
        ...(initial?.note ? { note: initial.note } : {}),
      });
    }
    if (!brandId) return setError("브랜드를 골라 주세요.");
    const base = { brandId, enabled: initial?.enabled ?? true };
    const needsQuery = kind !== "page" || follow;
    if (kind === "discover") {
      // 행사 이름은 기사에서 찾으므로 eventName 없음. 검색어를 비우면 "<브랜드> 할인 행사"
      const b = brands.find((x) => x.id === brandId);
      return onSave({ ...base, kind, url: b?.url ?? "", query: query.trim() || discoverQuery(b?.name ?? brandId), official: false });
    }
    if (needsQuery && query.trim().length < 2) return setError("검색어를 2자 이상 넣어 주세요. (예: 올영세일)");
    const words = needsQuery ? { query: query.trim(), eventName: eventName.trim() || query.trim() } : {};
    if (kind === "news") {
      const brandUrl = brands.find((b) => b.id === brandId)?.url ?? "";
      return onSave({ ...base, kind, url: brandUrl, ...words, official: false });
    }
    try {
      const u = new URL(url.trim());
      if (!/^https?:$/.test(u.protocol)) throw new Error();
    } catch {
      return setError("http(s) 주소를 넣어 주세요.");
    }
    if (kind === "rss") return onSave({ ...base, kind, url: url.trim(), ...words, official: false });
    if (kind === "listing") {
      return onSave({
        ...base,
        kind,
        url: url.trim(),
        official,
        render,
        ...(selector.trim() ? { selector: selector.trim() } : {}),
        ...(cardSelector.trim() ? { cardSelector: cardSelector.trim() } : {}),
        ...(initial?.note ? { note: initial.note } : {}),
      });
    }
    onSave({ ...base, kind, url: url.trim(), official, render, ...(follow ? { follow, ...words } : {}), ...(selector.trim() ? { selector: selector.trim() } : {}) });
  };

  return (
    <form className="flex flex-col gap-3 rounded-xl border bg-surface p-4" onSubmit={submit}>
      <div className="flex items-center gap-2">
        <b className="mr-auto">{initial ? "수정" : "감시 대상 추가"}</b>
        {(["page", "listing", "news", "rss", "discover", "community"] as const).map((k) => (
          <button
            key={k}
            type="button"
            aria-pressed={kind === k}
            onClick={() => setKind(k)}
            className={cn("rounded-lg border px-3 py-1.5 text-xs", kind === k ? "border-accent bg-accent/10 font-semibold" : "text-muted")}
          >
            {k === "page" ? "공지 페이지" : k === "listing" ? "기획전 목록" : k === "news" ? "뉴스 검색" : k === "rss" ? "RSS (블로그·보도자료)" : k === "discover" ? "새 행사 찾기" : "커뮤니티 (단서)"}
          </button>
        ))}
      </div>
      {kind !== "community" && (
        <select className={input} value={brandId} onChange={(e) => setBrandId(e.target.value)} aria-label="브랜드">
          <option value="">브랜드 선택</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      )}
      {kind === "community" && (
        <>
          <input className={input} value={url} onChange={(e) => setUrl(e.target.value)} placeholder="게시판 RSS 또는 목록 주소 https://" aria-label="주소" />
          <div className="grid gap-2 sm:grid-cols-2">
            <input className={input} value={site} onChange={(e) => setSite(e.target.value)} placeholder="사이트 이름 (예: 뽐뿌)" aria-label="사이트 이름" />
            <input
              className={input}
              value={postPattern}
              onChange={(e) => setPostPattern(e.target.value)}
              placeholder="목록 페이지의 글 주소 모양 (선택, 정규식)"
              aria-label="글 주소 모양"
            />
          </div>
          <p className="text-xs text-muted">
            글 제목·날짜·주소만 읽고 본문·작성자는 저장하지 않아요. 커뮤니티 글만으로는 확정하지 않고 승인 대기로 보내요. 글 속 공식몰 행사 링크에서 기간을 읽으면
            공식 근거로 등록해요. robots.txt가 막거나 봇 확인 페이지가 나오면 수집하지 않아요.
          </p>
        </>
      )}
      {kind !== "news" && kind !== "discover" && kind !== "community" && (
        <input
          className={input}
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder={kind === "rss" ? "RSS 피드 주소 https://" : kind === "listing" ? "공식몰 기획전·이벤트 목록 https://" : "이벤트·공지·뉴스룸 목록 페이지 https://"}
          aria-label="주소"
        />
      )}
      {kind === "discover" && (
        <>
          <input className={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="검색어 (비우면 '브랜드 할인 행사')" aria-label="검색어" />
          <p className="text-xs text-muted">기사 제목·요약에 브랜드 이름이 나온 것만 보고, 따옴표 속 행사 이름을 찾아요.</p>
        </>
      )}
      {(kind === "news" || kind === "rss" || (kind === "page" && follow)) && (
        <div className="grid gap-2 sm:grid-cols-2">
          <input className={input} value={query} onChange={(e) => setQuery(e.target.value)} placeholder="검색어 (예: 올영세일)" aria-label="검색어" />
          <input className={input} value={eventName} onChange={(e) => setEventName(e.target.value)} placeholder="달력에 보일 이름 (비우면 검색어)" aria-label="행사명" />
        </div>
      )}
      {kind === "rss" && (
        <p className="text-xs text-muted">
          피드 하나는 출처 1곳으로 세요. 다른 출처와 날짜가 맞으면 자동 등록돼요. 커뮤니티 게시판은 출처로 세지 않으니 &lsquo;커뮤니티 (단서)&rsquo;로 추가하세요.
        </p>
      )}
      {kind === "page" && (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={follow} onChange={(e) => setFollow(e.target.checked)} />
            목록에서 검색어가 들어간 글을 열어 보기 (뉴스룸·보도자료 목록용)
          </label>
          <input className={input} value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="감시할 영역 CSS 선택자 (선택, 예: .event-list)" aria-label="CSS 선택자" />
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={official} onChange={(e) => setOfficial(e.target.checked)} />
            공식 출처 (찾은 세일을 바로 등록)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={render} onChange={(e) => setRender(e.target.checked)} />
            브라우저로 열기 (자바스크립트로 그리는 페이지, 수집이 느려짐)
          </label>
        </>
      )}
      {kind === "listing" && (
        <>
          <div className="grid gap-2 sm:grid-cols-2">
            <input className={input} value={selector} onChange={(e) => setSelector(e.target.value)} placeholder="목록 영역 CSS 선택자 (선택)" aria-label="목록 영역 선택자" />
            <input
              className={input}
              value={cardSelector}
              onChange={(e) => setCardSelector(e.target.value)}
              placeholder="카드 하나 CSS 선택자 (선택, 예: .event-list > li)"
              aria-label="카드 선택자"
            />
          </div>
          <p className="text-xs text-muted">
            카드의 제목·기간·링크만 읽어 처음 보는 행사 이름을 찾아요. 쿠폰·응모·출석 이벤트, 상시 기획전, 60일 넘는 기간은 건너뛰어요. 공식 도메인이고 세일 이름이 뚜렷하면
            바로 등록하고, 애매하면 승인 대기로 보내요. robots.txt가 막거나 봇 확인·로그인이 나오면 수집하지 않아요.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={official} onChange={(e) => setOfficial(e.target.checked)} />
            공식 출처 (찾은 세일을 바로 등록)
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={render} onChange={(e) => setRender(e.target.checked)} />
            브라우저로 열기 (자바스크립트로 그리는 페이지, 수집이 느려짐)
          </label>
        </>
      )}
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit">저장</Button>
      </div>
    </form>
  );
}

const MONTHS = Array.from({ length: 12 }, (_, i) => i + 1);

function PatternsSection() {
  const { db, items, msg, run } = useCollection<Pattern>("patterns");
  const { brands, byId } = useBrands();
  const [adding, setAdding] = useState(false);

  const addDefaults = () =>
    run("기본 패턴 채우기", async () => {
      const have = new Set(items?.map((p) => `${p.brandId}|${p.title}`));
      const batch = writeBatch(db);
      for (const p of DEFAULT_PATTERNS) if (!have.has(`${p.brandId}|${p.title}`)) batch.set(doc(collection(db, "patterns")), p);
      await batch.commit();
    });

  return (
    <section className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="mr-auto font-bold">반복 패턴 (예상 일정)</h2>
        <Button variant="outline" size="sm" onClick={addDefaults}>
          <ListPlus /> 기본 패턴 채우기
        </Button>
        <Button size="sm" onClick={() => setAdding(true)}>
          <Plus /> 패턴 추가
        </Button>
      </div>
      <p className="text-xs text-muted">
        정기 세일 주기를 넣어 두면 앞으로 4개월치 &lsquo;예상&rsquo; 일정을 미리 만들고, 공식 발표나 보도가 잡히면 확정으로 바꿔요. 작년에 확정된 일정도 자동으로 1년 뒤 예상 일정이 돼요.
      </p>
      {msg && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm">{msg}</p>}
      {adding && (
        <PatternForm
          brands={brands.map((b) => ({ id: b.id, name: b.name }))}
          onCancel={() => setAdding(false)}
          onSave={(p) =>
            run("패턴 추가", async () => {
              await addDoc(collection(db, "patterns"), p);
              setAdding(false);
            })
          }
        />
      )}
      <ul className="divide-y overflow-hidden rounded-xl border bg-surface">
        {items?.map((p) => (
          <li key={p.id} className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm", !p.enabled && "opacity-60")}>
            <input
              type="checkbox"
              className="size-4 accent-[var(--accent)]"
              checked={p.enabled}
              aria-label="사용"
              onChange={(e) => run(e.target.checked ? "패턴 켬" : "패턴 끔", () => updateDoc(doc(db, "patterns", p.id), { enabled: e.target.checked }))}
            />
            <b>{byId[p.brandId]?.name ?? p.brandId}</b>
            <span>{p.title}</span>
            {p.suggested && (
              <span className="rounded-full bg-accent/15 px-2 py-0.5 text-[11px] font-semibold text-accent" title="수집기가 반복을 발견해 제안했어요. 맞으면 켜세요.">
                제안
              </span>
            )}
            <span className="text-xs text-muted">
              {p.months.length === 12 ? "매월" : `${p.months.join("·")}월`} {p.startDay}일
              {p.weekday !== undefined ? ` 무렵 ${"일월화수목금토"[p.weekday]}요일` : ""}부터 {p.days}일간
            </span>
            <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:underline">
              근거
            </a>
            <Button
              variant="ghost"
              size="icon"
              className="ml-auto"
              aria-label="삭제"
              onClick={() => confirm("이 패턴을 삭제할까요? (이미 만든 예상 일정은 남아요)") && run("패턴 삭제", () => deleteDoc(doc(db, "patterns", p.id)))}
            >
              <Trash2 />
            </Button>
          </li>
        ))}
        {items?.length === 0 && <li className="p-6 text-center text-sm text-muted">패턴이 없어요.</li>}
      </ul>
    </section>
  );
}

function PatternForm({ brands, onSave, onCancel }: { brands: { id: string; name: string }[]; onSave: (p: Omit<Pattern, "id">) => void; onCancel: () => void }) {
  const [brandId, setBrandId] = useState("");
  const [title, setTitle] = useState("");
  const [months, setMonths] = useState<number[]>([]);
  const [startDay, setStartDay] = useState(1);
  const [days, setDays] = useState(7);
  const [weekday, setWeekday] = useState<string>("");
  const [sourceUrl, setSourceUrl] = useState("");
  const [error, setError] = useState("");

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border bg-surface p-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (!brandId || !title.trim()) return setError("브랜드와 행사명을 넣어 주세요.");
        if (!months.length) return setError("열리는 달을 하나 이상 골라 주세요.");
        if (startDay < 1 || startDay > 31 || days < 1 || days > 60) return setError("시작일은 1~31, 기간은 1~60일로 넣어 주세요.");
        try {
          if (!/^https?:$/.test(new URL(sourceUrl).protocol)) throw new Error();
        } catch {
          return setError("근거 링크(기사, 공식 공지)를 넣어 주세요. 근거 없는 예상은 만들지 않아요.");
        }
        onSave({
          brandId,
          title: title.trim(),
          months: [...months].sort((a, b) => a - b),
          startDay,
          days,
          enabled: true,
          sourceUrl,
          ...(weekday !== "" ? { weekday: Number(weekday) } : {}),
        });
      }}
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <select className={input} value={brandId} onChange={(e) => setBrandId(e.target.value)} aria-label="브랜드">
          <option value="">브랜드 선택</option>
          {brands.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
        <input className={input} value={title} onChange={(e) => setTitle(e.target.value)} placeholder="행사명 (예: 올영세일)" aria-label="행사명" />
      </div>
      <div role="group" aria-label="열리는 달" className="flex flex-wrap gap-1">
        {MONTHS.map((m) => (
          <button
            key={m}
            type="button"
            aria-pressed={months.includes(m)}
            onClick={() => setMonths((x) => (x.includes(m) ? x.filter((y) => y !== m) : [...x, m]))}
            className={cn("w-11 rounded-md border py-1 text-xs", months.includes(m) ? "border-accent bg-accent/10 font-semibold" : "text-muted")}
          >
            {m}월
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <input type="number" min={1} max={31} className={cn(input, "w-20")} value={startDay} onChange={(e) => setStartDay(+e.target.value)} aria-label="시작일" />
        일부터
        <input type="number" min={1} max={60} className={cn(input, "w-20")} value={days} onChange={(e) => setDays(+e.target.value)} aria-label="기간" />
        일간 ·
        <select className={input} value={weekday} onChange={(e) => setWeekday(e.target.value)} aria-label="시작 요일">
          <option value="">날짜 그대로</option>
          {["일", "월", "화", "수", "목", "금", "토"].map((d, i) => (
            <option key={d} value={i}>
              가장 가까운 {d}요일
            </option>
          ))}
        </select>
      </div>
      <input className={input} value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} placeholder="근거 링크 https:// (기사, 공식 공지)" aria-label="근거 링크" />
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          취소
        </Button>
        <Button type="submit">저장</Button>
      </div>
    </form>
  );
}
