"use client";

import type { SaleEvent } from "@/data/types";
import { daysLeft, daysUntil, phaseOf } from "@/lib/calendar";
import { EventCard } from "./event-card";

interface Props {
  today: string;
  events: SaleEvent[];
  onSelect: (e: SaleEvent) => void;
}

export function ListView({ today, events, onSelect }: Props) {
  const live = events.filter((e) => phaseOf(e, today) === "live").sort((a, b) => daysLeft(a, today) - daysLeft(b, today));
  const upcoming = events
    .filter((e) => phaseOf(e, today) === "upcoming")
    .sort((a, b) => daysUntil(a, today) - daysUntil(b, today));

  const sections = [
    { title: "지금 진행 중", hint: "종료 임박 순", items: live },
    { title: "다가오는 세일", hint: "시작 빠른 순", items: upcoming },
  ];

  return (
    <div className="flex flex-col gap-8">
      {sections.map((s) => (
        <section key={s.title}>
          <div className="mb-3 flex items-baseline gap-2">
            <h2 className="text-lg font-bold">{s.title}</h2>
            <span className="text-sm text-muted">
              {s.items.length}개 · {s.hint}
            </span>
          </div>
          {s.items.length === 0 ? (
            <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted">해당하는 세일이 없어요.</p>
          ) : (
            <div className="grid gap-2 md:grid-cols-2">
              {s.items.map((e) => (
                <EventCard key={e.id} event={e} today={today} onClick={() => onSelect(e)} />
              ))}
            </div>
          )}
        </section>
      ))}
    </div>
  );
}
