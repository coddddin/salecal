import type { ReactNode } from "react";

/** 404·오류 같은 전체 화면 안내 (로고 + 제목 + 설명 + 버튼) */
export function StatusScreen({ code, title, children, actions }: { code: string; title: string; children: ReactNode; actions: ReactNode }) {
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col items-center justify-center gap-5 px-6 text-center">
      <span className="grid size-12 place-items-center rounded-xl bg-accent text-xl font-black text-accent-fg" aria-hidden>
        %
      </span>
      <p className="font-mono text-sm text-muted">{code}</p>
      <h1 className="text-2xl font-bold">{title}</h1>
      <div className="text-sm text-muted">{children}</div>
      <div className="flex flex-wrap justify-center gap-2">{actions}</div>
    </main>
  );
}
