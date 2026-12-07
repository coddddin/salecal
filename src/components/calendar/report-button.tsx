"use client";

import { Flag } from "lucide-react";
import { useEffect, useState } from "react";
import { LoginPopover } from "@/components/login-chooser";
import { Button } from "@/components/ui/button";
import { firebaseApp, loadFirestore } from "@/lib/firebase";
import { useAuth } from "@/lib/use-auth";

/** "정보가 틀려요" 신고. 3명 이상 신고하면 다음 수집 때 자동으로 숨겨진다. */
export function ReportButton({ eventId }: { eventId: string }) {
  const { user } = useAuth();
  const [state, setState] = useState<"idle" | "sending" | "done" | "error">("idle");

  useEffect(() => {
    const app = firebaseApp();
    if (!user || !app) return;
    let alive = true;
    loadFirestore()
      .then(({ doc, getDoc, getFirestore }) => getDoc(doc(getFirestore(app), "events", eventId, "reports", user.uid)))
      .then((d) => alive && d.exists() && setState("done"))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [user, eventId]);

  if (state === "done") return <p className="text-center text-xs text-muted">신고해 주셔서 고마워요. 확인 후 반영할게요.</p>;

  if (!user) {
    return (
      <LoginPopover side="top">
        <Button variant="ghost" size="sm" className="self-center text-muted">
          <Flag /> 정보가 틀려요 (로그인 필요)
        </Button>
      </LoginPopover>
    );
  }

  const report = async () => {
    setState("sending");
    try {
      const { doc, getFirestore, setDoc } = await loadFirestore();
      await setDoc(doc(getFirestore(firebaseApp()!), "events", eventId, "reports", user.uid), {
        reason: "날짜나 내용이 틀림",
        createdAt: new Date().toISOString(),
      });
      setState("done");
    } catch {
      setState("error");
    }
  };

  return (
    <Button variant="ghost" size="sm" className="self-center text-muted" onClick={report} disabled={state === "sending"}>
      <Flag /> {state === "error" ? "신고 실패, 다시 시도" : "정보가 틀려요"}
    </Button>
  );
}
