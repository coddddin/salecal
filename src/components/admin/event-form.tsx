"use client";

import { addDoc, collection, deleteField, doc, getFirestore, updateDoc } from "firebase/firestore";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { useBrands } from "@/components/brands-context";
import { CATEGORIES } from "@/data/brands";
import type { SaleEvent } from "@/data/types";
import { firebaseApp } from "@/lib/firebase";
import { DISCOUNT_MAX, validateEvent, type EventDraft } from "@/lib/validate-event";
import { cn } from "@/lib/utils";

const EMPTY: EventDraft = { brandId: "", title: "", start: "", end: "", status: "expected", summary: "", discount: "", sourceUrl: "" };

function toDraft(e: SaleEvent): EventDraft {
  return {
    brandId: e.brandId,
    title: e.title,
    start: e.start,
    end: e.end,
    status: e.status,
    summary: e.summary ?? "",
    discount: e.discount ?? "",
    sourceUrl: e.sourceUrl,
  };
}

/** editing: 수정할 일정, "new": 새 일정, null: 닫힘 */
export function EventFormSheet({
  editing,
  onClose,
  onSaved,
}: {
  editing: SaleEvent | "new" | null;
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  return (
    <Sheet open={editing !== null} onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="max-w-lg">
        {editing !== null && (
          // key로 열 때마다 폼 상태 초기화
          <EventForm key={editing === "new" ? "new" : editing.id} editing={editing} onSaved={onSaved} />
        )}
      </SheetContent>
    </Sheet>
  );
}

function EventForm({ editing, onSaved }: { editing: SaleEvent | "new"; onSaved: (message: string) => void }) {
  const isNew = editing === "new";
  const [draft, setDraft] = useState<EventDraft>(isNew ? EMPTY : toDraft(editing));
  const [keepSample, setKeepSample] = useState(!isNew && Boolean(editing.sample));
  const [touched, setTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");

  const { brands, byId } = useBrands();
  const brandIds = useMemo(() => new Set(brands.map((b) => b.id)), [brands]);
  const errors = validateEvent(draft, brandIds);
  const shown = touched ? errors : {};
  const set = <K extends keyof EventDraft>(k: K, v: EventDraft[K]) => setDraft((d) => ({ ...d, [k]: v }));

  const submit = async (ev: React.FormEvent) => {
    ev.preventDefault();
    setTouched(true);
    if (Object.keys(errors).length) return;
    setSaving(true);
    setSaveError("");
    try {
      const db = getFirestore(firebaseApp()!);
      const data: Omit<SaleEvent, "id"> = {
        brandId: draft.brandId,
        title: draft.title.trim(),
        start: draft.start,
        end: draft.end,
        status: draft.status,
        sourceUrl: draft.sourceUrl.trim(),
        verifiedAt: new Date().toISOString(),
        ...(draft.summary.trim() ? { summary: draft.summary.trim() } : {}),
        ...(draft.discount.trim() ? { discount: draft.discount.trim() } : {}),
        ...(keepSample ? { sample: true } : {}),
      };
      if (isNew) await addDoc(collection(db, "events"), { ...data, origin: "manual" });
      else
        // 문서를 통째로 바꾸지 않고 고친 칸만 반영 (출처·근거 기록 유지). 비운 칸은 지우고,
        // 관리자가 고친 일정은 '운영자 확인'으로 표시해 자동 수집이 덮어쓰지 않게 한다
        await updateDoc(doc(db, "events", editing.id), {
          ...data,
          origin: "manual",
          summary: data.summary ?? deleteField(),
          discount: data.discount ?? deleteField(),
          sample: data.sample ?? deleteField(),
        });
      onSaved(isNew ? `"${data.title}" 추가 완료` : `"${data.title}" 수정 완료`);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} className="flex flex-col gap-4" noValidate>
      <SheetTitle className="text-xl font-bold">{isNew ? "새 일정" : "일정 수정"}</SheetTitle>
      <SheetDescription className="-mt-2 text-sm text-muted">저장하면 &lsquo;마지막 확인 시각&rsquo;이 지금으로 기록돼요.</SheetDescription>

      <Field label="브랜드" error={shown.brandId}>
        <select
          className={inputCls(shown.brandId)}
          value={draft.brandId}
          onChange={(e) => {
            const brandId = e.target.value;
            setDraft((d) => ({ ...d, brandId, sourceUrl: d.sourceUrl || byId[brandId]?.url || "" }));
          }}
        >
          <option value="">선택</option>
          {CATEGORIES.map((c) => (
            <optgroup key={c.id} label={c.label}>
              {brands.filter((b) => b.category === c.id).map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
            </optgroup>
          ))}
        </select>
      </Field>

      <Field label="행사명" error={shown.title}>
        <input className={inputCls(shown.title)} value={draft.title} onChange={(e) => set("title", e.target.value)} placeholder="예: 올영세일 (겨울)" />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="시작일" error={shown.start}>
          <input type="date" className={inputCls(shown.start)} value={draft.start} onChange={(e) => set("start", e.target.value)} />
        </Field>
        <Field label="종료일 (포함)" error={shown.end}>
          <input type="date" className={inputCls(shown.end)} value={draft.end} min={draft.start || undefined} onChange={(e) => set("end", e.target.value)} />
        </Field>
      </div>

      <Field label="상태" error={shown.status} group>
        <div className="grid grid-cols-2 gap-2">
          {(
            [
              ["confirmed", "확정", "공식 발표 확인"],
              ["expected", "예상", "과거 패턴 기반"],
            ] as const
          ).map(([v, text, hint]) => (
            <button
              key={v}
              type="button"
              aria-pressed={draft.status === v}
              onClick={() => set("status", v)}
              className={cn(
                "rounded-lg border p-2.5 text-left text-sm",
                draft.status === v ? "border-accent bg-accent/10" : "hover:bg-surface-2",
              )}
            >
              <b className="block">{text}</b>
              <span className="text-xs text-muted">{hint}</span>
            </button>
          ))}
        </div>
      </Field>

      <Field label="출처 주소" error={shown.sourceUrl} hint="공지·이벤트 페이지 주소. 브랜드를 고르면 홈페이지가 먼저 들어가요.">
        <input className={inputCls(shown.sourceUrl)} value={draft.sourceUrl} onChange={(e) => set("sourceUrl", e.target.value)} placeholder="https://" inputMode="url" />
      </Field>

      <Field label="할인 정보 (선택)" error={shown.discount} hint="달력에 작게 보여요. 예: 최대 70%, 최대 80% · 장바구니 쿠폰 10%">
        <input className={inputCls(shown.discount)} value={draft.discount} onChange={(e) => set("discount", e.target.value)} placeholder="최대 70%" maxLength={DISCOUNT_MAX + 20} />
      </Field>

      <Field label="설명 (선택)" error={shown.summary}>
        <textarea className={cn(inputCls(shown.summary), "h-20 py-2")} value={draft.summary} onChange={(e) => set("summary", e.target.value)} placeholder="예: 최대 70% 할인, 앱 전용 쿠폰" />
      </Field>

      {!isNew && editing.sample && (
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" className="size-4 accent-[var(--accent)]" checked={keepSample} onChange={(e) => setKeepSample(e.target.checked)} />
          예시 데이터로 유지 <span className="text-muted">(실제 일정이면 체크 해제)</span>
        </label>
      )}

      {saveError && <p className="text-sm text-rose-500">저장 실패: {saveError}</p>}

      <Button type="submit" disabled={saving}>
        {saving ? "저장 중…" : isNew ? "추가" : "저장"}
      </Button>
    </form>
  );
}

function inputCls(error?: string) {
  return cn(
    "h-10 w-full rounded-lg border bg-background px-3 text-sm outline-none focus:border-accent [color-scheme:light] dark:[color-scheme:dark]",
    error && "border-rose-500",
  );
}

function Field({
  label,
  error,
  hint,
  group,
  children,
}: {
  label: string;
  error?: string;
  hint?: string;
  /** 여러 버튼을 묶는 경우 label 대신 div */
  group?: boolean;
  children: React.ReactNode;
}) {
  const Wrap = group ? "div" : "label";
  return (
    <Wrap className="flex flex-col gap-1.5" {...(group ? { role: "group", "aria-label": label } : {})}>
      <span className="text-sm font-medium">{label}</span>
      {children}
      {error ? <span className="text-xs text-rose-500">{error}</span> : hint ? <span className="text-xs text-muted">{hint}</span> : null}
    </Wrap>
  );
}
