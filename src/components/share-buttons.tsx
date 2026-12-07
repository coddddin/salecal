"use client";

import { Check, Link2, MessageCircle, Share2 } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import type { SaleEvent } from "@/data/types";
import { kakaoShareEnabled, preloadKakao, shareToKakao } from "@/lib/kakao-share";
import { shareContent } from "@/lib/share";
import { cn } from "@/lib/utils";

const subscribeNone = () => () => {};
const canNativeShare = () => typeof navigator !== "undefined" && typeof navigator.share === "function";

/**
 * 일정 공유 버튼들.
 * - 카카오톡: JS 키가 있으면 카카오 SDK로 카드 공유, 없으면 기기 공유 시트(모바일에서 카카오톡 선택 가능)
 * - 링크 복사: 항상
 */
export function ShareButtons({ event, brandName, today, className }: { event: SaleEvent; brandName?: string; today: string; className?: string }) {
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const native = useSyncExternalStore(subscribeNone, canNativeShare, () => false);
  const content = shareContent(event, brandName, today);

  useEffect(() => {
    preloadKakao();
  }, []);

  const absUrl = () => new URL(content.path, window.location.origin).href;

  const nativeShare = async () => {
    try {
      await navigator.share({ title: content.title, text: content.text, url: absUrl() });
    } catch (err) {
      if ((err as Error)?.name !== "AbortError") setError("공유하지 못했어요. 링크 복사를 이용해 주세요.");
    }
  };

  const kakao = async () => {
    setError(null);
    if (!kakaoShareEnabled) return nativeShare();
    try {
      await shareToKakao({
        title: content.title,
        description: content.text,
        imageUrl: new URL(`${content.path}/opengraph-image`, window.location.origin).href,
        url: absUrl(),
      });
    } catch (err) {
      console.warn("[share] 카카오톡 공유 실패:", err);
      if (native) return nativeShare();
      setError("카카오톡 공유를 열지 못했어요. 링크 복사를 이용해 주세요.");
    }
  };

  const copy = async () => {
    setError(null);
    try {
      await navigator.clipboard.writeText(`${content.title}\n${content.text}\n${absUrl()}`);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError("복사하지 못했어요.");
    }
  };

  // 카카오 키도 없고 기기 공유도 없으면(대부분 PC) 카카오 버튼은 숨기고 링크 복사만
  const showKakao = kakaoShareEnabled || native;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      <div className={cn("grid gap-2", showKakao ? "grid-cols-2" : "grid-cols-1")}>
        {showKakao && (
          <Button
            type="button"
            onClick={kakao}
            className="border-transparent bg-[#FEE500] text-[#191919] hover:bg-[#FEE500]/85"
            aria-label={kakaoShareEnabled ? "카카오톡으로 공유" : "공유하기 (카카오톡 등)"}
          >
            {kakaoShareEnabled ? <MessageCircle className="fill-current" /> : <Share2 />} {kakaoShareEnabled ? "카카오톡 공유" : "공유하기"}
          </Button>
        )}
        <Button type="button" variant="outline" onClick={copy}>
          {copied ? <Check /> : <Link2 />} {copied ? "복사됨" : "링크 복사"}
        </Button>
      </div>
      {error && <p className="text-center text-xs text-rose-500">{error}</p>}
    </div>
  );
}
