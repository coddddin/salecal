"use client";

import { LogIn, LogOut, Shield } from "lucide-react";
import Link from "next/link";
import { LoginButtons, LoginPopover } from "@/components/login-chooser";
import { Button } from "@/components/ui/button";
import { logout, useAuth } from "@/lib/use-auth";

export function UserMenu({ compact = false }: { compact?: boolean }) {
  const { user, isAdmin, loading } = useAuth();
  if (loading) return <div className="h-9 w-20 animate-pulse rounded-lg bg-surface-2" />;

  if (!user) {
    if (!compact) return <LoginButtons />;
    return (
      <LoginPopover align="end">
        <Button variant="outline" size="icon" aria-label="로그인">
          <LogIn />
        </Button>
      </LoginPopover>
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
