"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "@/lib/push-client";
import { captureInstallPrompt } from "@/lib/install-prompt";

/** 서비스 워커 등록 + 설치 안내(beforeinstallprompt) 받아 두기. 화면에는 아무것도 그리지 않는다. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    void registerServiceWorker();
    return captureInstallPrompt();
  }, []);
  return null;
}
