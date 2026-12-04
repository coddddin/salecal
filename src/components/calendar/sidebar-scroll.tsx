"use client";

import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * 스크롤바 없이 스크롤되는 영역.
 * 아래에 내용이 더 있으면 바닥을 흐리게 해서 '더 있다'는 걸 보여 주고, 끝까지 내리면 흐림이 사라진다.
 */
export function SidebarScroll({ children, className }: { children: React.ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const [moreBelow, setMoreBelow] = useState(false);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const update = () => setMoreBelow(el.scrollTop + el.clientHeight < el.scrollHeight - 4);
    update();
    el.addEventListener("scroll", update, { passive: true });
    const ro = new ResizeObserver(update);
    ro.observe(el);
    // 브랜드 '더보기'처럼 안쪽 내용 높이가 바뀌는 경우도 반영
    for (const child of Array.from(el.children)) ro.observe(child);
    return () => {
      el.removeEventListener("scroll", update);
      ro.disconnect();
    };
  }, []);

  return (
    <div className="relative min-h-0 flex-1">
      <div ref={ref} className={cn("no-scrollbar h-full overflow-y-auto", className)}>
        {children}
      </div>
      <div
        aria-hidden
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-background to-transparent transition-opacity duration-200",
          moreBelow ? "opacity-100" : "opacity-0",
        )}
      />
    </div>
  );
}
