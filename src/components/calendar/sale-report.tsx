"use client";

import { Megaphone } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useBrands } from "@/components/brands-context";
import { LoginButtons } from "@/components/login-chooser";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { CATEGORIES } from "@/data/brands";
import { rangeLabel } from "@/lib/dates";
import { firebaseApp, loadFirestore } from "@/lib/firebase";
import {
  EMPTY_REPORT,
  kstDay,
  nextReportSlot,
  OTHER_BRAND,
  REPORT_DAILY_LIMIT,
  REPORT_MAX,
  reportId,
  toReportDoc,
  validateReport,
  type ReportDraft,
  type SaleReport,
} from "@/lib/sale-report";
import { useAuth } from "@/lib/use-auth";
import { cn } from "@/lib/utils";

const STATUS: Record<SaleReport["status"], [string, string]> = {
  pending: ["검토 중", "bg-surface-2 text-muted"],
  approved: ["달력에 추가됨", "bg-live/15 text-live"],
  rejected: ["반영 안 됨", "bg-surface-2 text-muted"],
};

/**
 * 세일 제보 버튼 + 시트. compact = 달력 옆 작은 타일, 아니면 일반 버튼.
 * brand: 브랜드 페이지에서 열 때 미리 고를 브랜드
 */
export function SaleReportButton({ compact = false, brand }: { compact?: boolean; brand?: { id: string; name: string } }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      {compact ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="flex flex-col items-center justify-center gap-1 rounded-xl border bg-surface px-1 py-2.5 text-center text-[11px] leading-tight text-muted transition hover:border-accent hover:text-foreground"
          title="달력에 없는 세일을 알려주세요"
        >
          <Megaphone className="size-4 text-accent" />
          <span className="font-medium text-foreground">세일 제보</span>
        </button>
      ) : (
        <Button variant="outline" className="w-full sm:w-auto" onClick={() => setOpen(true)}>
          <Megaphone /> 세일 제보하기
        </Button>
      )}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent>{open && <SaleReportPanel brand={brand} />}</SheetContent>
      </Sheet>
    </>
  );
}

function SaleReportPanel({ brand }: { brand?: { id: string; name: string } }) {
  const { user, loading } = useAuth();

  return (
    <div className="flex flex-col gap-5">
      <div>
        <SheetTitle className="text-xl font-bold">세일 제보</SheetTitle>
        <SheetDescription className="mt-1 text-sm text-muted">
          달력에 아직 없는 세일을 알려 주세요. 근거 링크를 확인한 뒤 달력에 올려요.
        </SheetDescription>
      </div>
      {loading ? (
        <p className="text-sm text-muted">확인 중…</p>
      ) : !user ? (
        <div className="rounded-xl border p-4">
          <p className="mb-3 text-sm text-muted">제보하려면 로그인해 주세요. 제보한 사람은 다른 이용자에게 보이지 않아요.</p>
          <LoginButtons />
        </div>
      ) : (
        <ReportForm uid={user.uid} brand={brand} />
      )}
    </div>
  );
}

function ReportForm({ uid, brand }: { uid: string; brand?: { id: string; name: string } }) {
  const { brands } = useBrands();
  // 브랜드 페이지에서 열었는데 목록에 없는 브랜드(관리자가 나중에 추가한 곳 등)면 선택지에 따로 더한다
  const extra = brand && !brands.some((b) => b.id === brand.id) ? brand : null;
  const brandIds = useMemo(() => new Set([...brands.map((b) => b.id), ...(extra ? [extra.id] : [])]), [brands, extra]);
  const [draft, setDraft] = useState<ReportDraft>({ ...EMPTY_REPORT, brandId: brand?.id ?? "" });
  const [touched, setTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [mine, setMine] = useState<SaleReport[] | null>(null);
  /** 불러온 시점의 KST 날짜 번호 (렌더 중에 Date.now()를 부르지 않으려고 같이 저장) */
  const [today, setToday] = useState(0);
  const [version, setVersion] = useState(0);

  const errors = validateReport(draft, brandIds);
  const shown = touched ? errors : {};
  const set = <K extends keyof ReportDraft>(k: K, v: ReportDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  // 내 제보 (규칙상 본인 것만 읽을 수 있어 uid 조건이 꼭 필요)
  useEffect(() => {
    const app = firebaseApp();
    if (!app) return;
    let alive = true;
    loadFirestore()
      .then(({ collection, getDocs, getFirestore, query, where }) => getDocs(query(collection(getFirestore(app), "saleReports"), where("uid", "==", uid))))
      .then((s) => {
        if (!alive) return;
        const list = s.docs.map((d) => ({ ...(d.data() as SaleReport), id: d.id }));
        list.sort((a, b) => (b.createdAt?.toMillis() ?? 0) - (a.createdAt?.toMillis() ?? 0));
        setMine(list);
        setToday(kstDay(Date.now()));
      })
      .catch(() => alive && setMine([]));
    return () => {
      alive = false;
    };
  }, [uid, version]);

  const usedToday = mine?.filter((r) => r.id.startsWith(`${uid}_${today}_`)).length ?? 0;
  const left = Math.max(0, REPORT_DAILY_LIMIT - usedToday);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setTouched(true);
    setMsg(null);
    if (Object.keys(errors).length) return;
    const app = firebaseApp();
    if (!app) return setMsg({ ok: false, text: "Firebase 설정이 없어요." });
    setBusy(true);
    try {
      const { collection, doc, getDocs, getFirestore, query, serverTimestamp, setDoc, where } = await loadFirestore();
      const db = getFirestore(app);
      // 방금 다른 탭에서 보냈을 수도 있으니 보내기 직전에 다시 확인
      const existing = await getDocs(query(collection(db, "saleReports"), where("uid", "==", uid)));
      const day = kstDay(Date.now());
      const n = nextReportSlot(uid, day, existing.docs.map((d) => d.id));
      if (n === null) {
        setMsg({ ok: false, text: `제보는 하루 ${REPORT_DAILY_LIMIT}건까지 할 수 있어요. 내일 다시 알려 주세요.` });
        return;
      }
      const dup = existing.docs.some((d) => {
        const r = d.data() as SaleReport;
        return r.status === "pending" && r.brandId === draft.brandId && r.title.trim() === draft.title.trim() && r.start === draft.start;
      });
      if (dup) {
        setMsg({ ok: false, text: "같은 제보가 이미 검토 중이에요." });
        return;
      }
      await setDoc(doc(db, "saleReports", reportId(uid, day, n)), { ...toReportDoc(draft, uid), createdAt: serverTimestamp() });
      setMsg({ ok: true, text: "제보해 주셔서 고마워요! 확인한 뒤 달력에 올릴게요." });
      setDraft({ ...EMPTY_REPORT, brandId: brand?.id ?? "" });
      setTouched(false);
      setVersion((v) => v + 1);
    } catch (err) {
      // 자정 직후 기기 시계가 어긋나면 규칙(서버 시각 기준 날짜)에 걸릴 수 있다
      setMsg({ ok: false, text: `제보하지 못했어요. 잠시 후 다시 시도해 주세요. (${err instanceof Error ? err.message : String(err)})` });
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
        <Field label="브랜드" error={shown.brandId}>
          <select className={inputCls(shown.brandId)} value={draft.brandId} onChange={(e) => set("brandId", e.target.value)}>
            <option value="">선택</option>
            {CATEGORIES.map((c) => {
              const list = brands.filter((b) => b.category === c.id);
              return list.length ? (
                <optgroup key={c.id} label={c.label}>
                  {list.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </optgroup>
              ) : null;
            })}
            {extra && <option value={extra.id}>{extra.name}</option>}
            <option value={OTHER_BRAND}>기타 (직접 입력)</option>
          </select>
        </Field>

        {draft.brandId === OTHER_BRAND && (
          <Field label="브랜드 이름" error={shown.brandName}>
            <input
              className={inputCls(shown.brandName)}
              value={draft.brandName}
              onChange={(e) => set("brandName", e.target.value)}
              placeholder="예: 무신사 스탠다드"
              maxLength={REPORT_MAX.brandName}
            />
          </Field>
        )}

        <Field label="행사 이름" error={shown.title}>
          <input
            className={inputCls(shown.title)}
            value={draft.title}
            onChange={(e) => set("title", e.target.value)}
            placeholder="예: 겨울 정기 세일"
            maxLength={REPORT_MAX.title}
          />
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="시작일" error={shown.start}>
            <input type="date" className={inputCls(shown.start)} value={draft.start} onChange={(e) => set("start", e.target.value)} />
          </Field>
          <Field label="종료일 (포함)" error={shown.end}>
            <input type="date" className={inputCls(shown.end)} value={draft.end} min={draft.start || undefined} onChange={(e) => set("end", e.target.value)} />
          </Field>
        </div>

        <Field label="근거 링크" error={shown.sourceUrl} hint="공식 공지, 이벤트 페이지, 기사 주소 (http·https)">
          <input
            className={inputCls(shown.sourceUrl)}
            value={draft.sourceUrl}
            onChange={(e) => set("sourceUrl", e.target.value)}
            placeholder="https://"
            inputMode="url"
            maxLength={REPORT_MAX.url}
          />
        </Field>

        <Field label={`메모 (선택, ${draft.note.length}/${REPORT_MAX.note})`} error={shown.note}>
          <textarea
            className={cn(inputCls(shown.note), "h-20 py-2")}
            value={draft.note}
            onChange={(e) => set("note", e.target.value)}
            placeholder="예: 앱에서만 진행, 최대 70%"
            maxLength={REPORT_MAX.note}
          />
        </Field>

        {msg && <p className={cn("text-sm", msg.ok ? "text-live" : "text-danger")}>{msg.text}</p>}

        <Button type="submit" disabled={busy || (mine !== null && left === 0)}>
          {busy ? "보내는 중…" : "제보하기"}
        </Button>
        <p className="-mt-2 text-center text-xs text-muted">
          오늘 {left}건 더 제보할 수 있어요 (하루 {REPORT_DAILY_LIMIT}건)
        </p>
      </form>

      {mine && mine.length > 0 && (
        <section>
          <h3 className="mb-2 text-sm font-semibold">내 제보</h3>
          <ul className="flex flex-col gap-1.5">
            {mine.slice(0, 10).map((r) => (
              <li key={r.id} className="flex items-center gap-3 rounded-lg border bg-surface px-3 py-2 text-sm">
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{r.title}</span>
                  <span className="text-xs text-muted">{rangeLabel(r.start, r.end)}</span>
                </span>
                <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold", STATUS[r.status][1])}>{STATUS[r.status][0]}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

function inputCls(error?: string) {
  return cn(
    "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent [color-scheme:light] dark:[color-scheme:dark]",
    error && "border-danger",
  );
}

function Field({ label, error, hint, children }: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="text-xs text-danger">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </label>
  );
}
