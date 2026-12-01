"use client";

import { LogIn, LogOut, Shield } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { logout, signInWithGoogle, useAuth } from "@/lib/use-auth";

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { user, isAdmin, loading } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const login = async () => {
    setBusy(true);
    setError(null);
    setError(await signInWithGoogle());
    setBusy(false);
  };

  if (loading) return <div className="h-9 w-20 animate-pulse rounded-lg bg-surface-2" />;

  if (!user) {
    return (
      <div className="relative flex flex-col gap-2">
        <Button variant="outline" size={compact ? "icon" : "default"} onClick={login} disabled={busy} aria-label="Google로 로그인">
          <LogIn />
          {!compact && (busy ? "로그인 중…" : "Google로 로그인")}
        </Button>
        {error && (
          <p
            role="alert"
            className={
              compact
                ? "absolute top-11 right-0 z-30 w-64 rounded-lg border bg-surface p-3 text-xs shadow-lg"
                : "text-xs leading-relaxed text-rose-500"
            }
          >
            {error}
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2">
      {!compact && (
        <span className="flex min-w-0 flex-1 items-center gap-2 text-sm">
          {user.photoURL ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={user.photoURL} alt="" className="size-7 rounded-full" referrerPolicy="no-referrer" />
          ) : null}
          <span className="truncate">{user.displayName ?? "사용자"}</span>
        </span>
      )}
      {isAdmin && (
        <Button variant="ghost" size="icon" asChild aria-label="관리자">
          <Link href="/admin">
            <Shield />
          </Link>
        </Button>
      )}
      <Button variant="ghost" size="icon" onClick={() => logout()} aria-label="로그아웃">
        <LogOut />
      </Button>
    </div>
  );
}
