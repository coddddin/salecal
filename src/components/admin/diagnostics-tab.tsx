"use client";

import { collection, getDocs, getFirestore } from "firebase/firestore";
import { useEffect, useMemo, useState } from "react";
import { useBrands } from "@/components/brands-context";
import { learnSeriesModels, nextPredicted } from "../../../crawler/history-model";
import { HISTORY } from "@/data/history";
import type { Source } from "@/data/types";
import { todayKST } from "@/lib/dates";
import { firebaseApp } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { ago } from "./sources-tab";

export interface RunInfo {
  at: string;
  created: string[];
  confirmed: string[];
  predicted?: string[];
  corrected?: string[];
  hidden?: string[];
  discovered?: { brandId: string; name: string }[];
  candidates: number;
  sources: { id: string; status: string }[];
}

function kindLabel(s: Source) {
  if (s.kind === "news") return "뉴스";
  if (s.kind === "rss") return "RSS";
  if (s.kind === "discover") return "새 행사 찾기";
  if (s.kind === "community") return "커뮤니티 단서";
  if (s.kind === "listing") return "기획전 목록";
  return s.follow ? "뉴스룸" : "공지";
}

export function DiagnosticsTab({ lastRun }: { lastRun: RunInfo | null }) {
  const db = useMemo(() => getFirestore(firebaseApp()!), []);
  const { byId } = useBrands();
  const [items, setItems] = useState<Source[] | null>(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    let alive = true;
    getDocs(collection(db, "sources"))
      .then((s) => alive && setItems(s.docs.map((d) => ({ ...(d.data() as Source), id: d.id }))))
      .catch((e) => alive && setErr(String(e)));
    return () => {
      alive = false;
    };
  }, [db]);

  const sorted = useMemo(
    () =>
      items?.slice().sort((a, b) => Number(!!b.lastError) - Number(!!a.lastError) || Number(b.enabled) - Number(a.enabled) || a.brandId.localeCompare(b.brandId)),
    [items],
  );
  const errorCount = items?.filter((s) => s.lastError).length ?? 0;

  return (
    <section className="flex flex-col gap-3">
      <div className="rounded-xl border bg-surface px-4 py-3 text-xs leading-relaxed text-muted">
        {lastRun ? (
          <>
            <b className="text-foreground">마지막 실행</b> {ago(lastRun.at)} · 새 일정 {lastRun.created.length}
            {lastRun.discovered?.length ? ` (새로 찾은 행사 ${lastRun.discovered.map((d) => d.name).join(", ")})` : ""} · 확정 {lastRun.confirmed.length} · 날짜 정정{" "}
            {lastRun.corrected?.length ?? 0} · 숨김 {lastRun.hidden?.length ?? 0} · 예상 {lastRun.predicted?.length ?? 0} · 승인 대기 +{lastRun.candidates} · 감시{" "}
            {lastRun.sources.length}곳 · 오류 <span className={cn(errorCount > 0 && "font-semibold text-danger")}>{errorCount}</span>
          </>
        ) : (
          "실행 기록이 아직 없어요."
        )}
      </div>
      {err && <p className="rounded-lg bg-surface-2 px-3 py-2 text-sm text-danger">{err}</p>}
      {!items && !err && <p className="text-sm text-muted">불러오는 중…</p>}
      {sorted && (
        <div className="overflow-x-auto rounded-xl border bg-surface">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b bg-surface-2 text-muted">
              <tr>
                <th className="px-3 py-2 font-medium">브랜드</th>
                <th className="px-3 py-2 font-medium">종류</th>
                <th className="px-3 py-2 font-medium">대상</th>
                <th className="px-3 py-2 font-medium">사용</th>
                <th className="px-3 py-2 font-medium">마지막 확인</th>
                <th className="px-3 py-2 font-medium">결과</th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {sorted.map((s) => (
                <tr key={s.id} className={cn("align-top", !s.enabled && "opacity-60", s.lastError && "bg-rose-500/5")}>
                  <td className="px-3 py-2 font-semibold whitespace-nowrap">{s.kind === "community" ? (s.site ?? "커뮤니티") : (byId[s.brandId]?.name ?? s.brandId)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">{kindLabel(s)}</td>
                  <td className="max-w-[220px] px-3 py-2 break-all">
                    {s.kind === "news" || s.kind === "discover" ? s.query : s.follow ? `“${s.query}” · ${s.url}` : s.url}
                    {s.note && <span className="block text-muted">메모: {s.note}</span>}
                  </td>
                  <td className="px-3 py-2 whitespace-nowrap">{s.enabled ? "켜짐" : "꺼짐"}</td>
                  <td className="px-3 py-2 whitespace-nowrap text-muted">{ago(s.lastCheckedAt)}</td>
                  <td className={cn("px-3 py-2", s.lastError ? "text-danger" : "text-muted")}>{s.lastError || s.lastResult || "-"}</td>
                </tr>
              ))}
              {sorted.length === 0 && (
                <tr>
                  <td colSpan={6} className="p-6 text-center text-muted">
                    감시 대상이 없어요.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
      <SeriesModels />
    </section>
  );
}

/** 과거 기록(최근 5년)에서 배운 행사별 규칙 */
function SeriesModels() {
  const { byId } = useBrands();
  const today = useMemo(() => todayKST(), []);
  const models = useMemo(() => learnSeriesModels(HISTORY).map((m) => ({ m, next: nextPredicted(m, today) })), [today]);
  return (
    <div className="overflow-x-auto rounded-xl border bg-surface">
      <p className="border-b bg-surface-2 px-3 py-2 text-xs font-semibold">과거 기록 예측 규칙 ({models.length}개 · 기록 {HISTORY.length}건)</p>
      <table className="w-full min-w-[640px] text-left text-xs">
        <thead className="border-b text-muted">
          <tr>
            <th className="px-3 py-2 font-medium">브랜드</th>
            <th className="px-3 py-2 font-medium">행사</th>
            <th className="px-3 py-2 font-medium">회차</th>
            <th className="px-3 py-2 font-medium">규칙</th>
            <th className="px-3 py-2 font-medium">신뢰도</th>
            <th className="px-3 py-2 font-medium">다음 예상</th>
          </tr>
        </thead>
        <tbody className="divide-y">
          {models.map(({ m, next }) => (
            <tr key={`${m.brandId}|${m.series}`} className="align-top">
              <td className="px-3 py-2 font-semibold whitespace-nowrap">{byId[m.brandId]?.name ?? m.brandId}</td>
              <td className="px-3 py-2 whitespace-nowrap">{m.series}</td>
              <td className="px-3 py-2">{m.n}</td>
              <td className="px-3 py-2 text-muted">{m.explanation}</td>
              <td className="px-3 py-2 whitespace-nowrap">
                {m.level} ({m.confidence.toFixed(2)})
              </td>
              <td className="px-3 py-2 whitespace-nowrap">{next ? `${next.start} ~ ${next.end}` : "-"}</td>
            </tr>
          ))}
          {models.length === 0 && (
            <tr>
              <td colSpan={6} className="p-6 text-center text-muted">
                회차가 2개 이상인 과거 기록이 아직 없어요.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}
