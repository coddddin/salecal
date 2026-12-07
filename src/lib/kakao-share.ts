/**
 * 카카오톡 공유 (카카오 JavaScript SDK). NEXT_PUBLIC_KAKAO_JS_KEY 가 있을 때만 쓴다.
 * 키가 없으면 버튼이 기기 공유 시트(navigator.share, 모바일에선 카카오톡이 목록에 나옴)로 대신한다.
 * 카카오 Developers 앱 → 플랫폼 → Web 에 사이트 도메인을 등록해야 동작한다.
 */
export const KAKAO_JS_KEY = process.env.NEXT_PUBLIC_KAKAO_JS_KEY?.trim() || "";
export const kakaoShareEnabled = KAKAO_JS_KEY.length > 0;

// 버전 고정 + 무결성 해시 (CDN 파일이 바뀌면 로드 거부). 올릴 때 해시도 같이 바꾼다:
//   curl -s https://t1.kakaocdn.net/kakao_js_sdk/<버전>/kakao.min.js | openssl dgst -sha384 -binary | openssl base64 -A
const SDK_URL = "https://t1.kakaocdn.net/kakao_js_sdk/2.8.1/kakao.min.js";
const SDK_INTEGRITY = "sha384-OL+ylM/iuPLtW5U3XcvLSGhE8JzReKDank5InqlHGWPhb4140/yrBw0bg0y7+C9J";

interface KakaoSDK {
  init(key: string): void;
  isInitialized(): boolean;
  Share: { sendDefault(settings: Record<string, unknown>): void };
}
declare global {
  interface Window {
    Kakao?: KakaoSDK;
  }
}

let loading: Promise<KakaoSDK> | null = null;

function loadSdk(): Promise<KakaoSDK> {
  if (window.Kakao) return Promise.resolve(window.Kakao);
  loading ??= new Promise<KakaoSDK>((resolve, reject) => {
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.integrity = SDK_INTEGRITY;
    s.crossOrigin = "anonymous";
    s.async = true;
    s.onload = () => (window.Kakao ? resolve(window.Kakao) : reject(new Error("Kakao SDK 없음")));
    s.onerror = () => {
      loading = null;
      reject(new Error("Kakao SDK를 불러오지 못했어요"));
    };
    document.head.appendChild(s);
  });
  return loading;
}

/** 버튼에 마우스를 올리거나 화면에 보일 때 미리 불러 두기 (클릭 시 팝업 차단 방지) */
export function preloadKakao(): void {
  if (kakaoShareEnabled) void loadSdk().catch(() => {});
}

export async function shareToKakao(opts: { title: string; description: string; imageUrl: string; url: string; buttonTitle?: string }) {
  const Kakao = await loadSdk();
  if (!Kakao.isInitialized()) Kakao.init(KAKAO_JS_KEY);
  Kakao.Share.sendDefault({
    objectType: "feed",
    content: {
      title: opts.title,
      description: opts.description,
      imageUrl: opts.imageUrl,
      imageWidth: 1200,
      imageHeight: 630,
      link: { mobileWebUrl: opts.url, webUrl: opts.url },
    },
    buttons: [{ title: opts.buttonTitle ?? "일정 보기", link: { mobileWebUrl: opts.url, webUrl: opts.url } }],
  });
}
