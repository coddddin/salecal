/**
 * 카카오(Daum) 검색 API: 웹문서·블로그·카페. 원문 주소와 작성 시각을 준다 (Google 뉴스처럼 robots.txt가 막힌 중계 링크가 아님).
 * 키: 카카오 Developers 앱의 REST API 키 (카카오 로그인과 같은 키). 환경 변수 KAKAO_REST_API_KEY가 있을 때만 쓴다.
 *
 * 결과의 성격 (news.ts NewsKind):
 * - 웹문서: "web" (성격 모름) → combineNews가 언론사 도메인이면 언론 보도(press), 아니면 이용자 글(ugc)로 정한다
 * - 블로그·카페: "ugc" → 언론 합의에 세지 않고 커뮤니티 단서로만 쓴다. 언론사는 "도메인/블로그·카페 이름"
 * 제목·요약·주소·날짜만 쓰고, 블로그·카페 본문은 저장하지 않는다.
 */
import { fetchWithRetry } from "./http";
import { kstDate, stripTags, type NewsItem, type NewsSearch } from "./news";

export type DaumTarget = "web" | "blog" | "cafe";

const LABEL: Record<DaumTarget, string> = { web: "Daum 웹", blog: "Daum 블로그", cafe: "Daum 카페" };
const CHANNEL: Record<DaumTarget, string> = { web: "웹", blog: "블로그", cafe: "카페" };
/** 한 번에 받는 결과 수 (API 상한 50). 1쪽만 받는다 */
export const DAUM_PAGE_SIZE = 50;
/** 요청 하나의 시간 제한 */
export const DAUM_TIMEOUT_MS = 10_000;
/** 응답 없음·서버 오류가 이만큼 연달아 나면 이번 실행에서는 그만 쓴다 (감시 대상 시간 제한을 갉아먹지 않게) */
export const DAUM_MAX_CONSECUTIVE_FAILURES = 3;

/** 웹문서 결과 중 이런 곳은 처음부터 이용자 글로 본다 (블로그·카페·SNS·동영상) */
const UGC_HOSTS = [
  "blog.naver.com",
  "m.blog.naver.com",
  "post.naver.com",
  "cafe.naver.com",
  "cafe.daum.net",
  "blog.daum.net",
  "tistory.com",
  "brunch.co.kr",
  "velog.io",
  "medium.com",
  "instagram.com",
  "facebook.com",
  "x.com",
  "twitter.com",
  "youtube.com",
  "threads.net",
  "kin.naver.com",
];

/** 여러 사람이 같은 도메인에 쓰는 곳 (주소 첫 칸이 블로그·카페 아이디) */
const SHARED_UGC_HOSTS = ["blog.naver.com", "m.blog.naver.com", "cafe.naver.com", "m.cafe.naver.com", "cafe.daum.net", "m.cafe.daum.net", "blog.daum.net", "post.naver.com", "brunch.co.kr"];

interface DaumDoc {
  title?: string;
  contents?: string;
  url?: string;
  datetime?: string;
  blogname?: string;
  cafename?: string;
}

/** 태그·엔터티 제거. 검색어 강조 <b>가 엔터티로 한 번 더 감싸여 와도(&lt;b&gt;) 지운다 */
const clean = (s: string) => stripTags(s).replace(/<\/?b>/gi, "");

const hostOf = (url: string) => {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return "";
  }
};

/** 검색 API 응답(JSON) → 기사 목록. 제목·요약의 <b> 태그와 HTML 엔터티를 지우고, 시각은 한국 날짜로 */
export function parseDaumSearch(body: unknown, target: DaumTarget): NewsItem[] {
  const docs = (body as { documents?: DaumDoc[] } | null)?.documents ?? [];
  const out: NewsItem[] = [];
  for (const d of docs) {
    const link = (d.url ?? "").trim();
    const host = hostOf(link);
    const pub = new Date(d.datetime ?? "");
    if (!host || !/^https?:\/\//i.test(link) || isNaN(+pub)) continue;
    const title = clean(d.title ?? "");
    if (!title) continue;
    const ugcHost = UGC_HOSTS.some((h) => host === h || host.endsWith(`.${h}`));
    // 웹문서로 나온 블로그·카페 글은 주소 첫 칸(blog.naver.com/아이디)으로 글쓴 곳을 구분한다
    const firstPath = SHARED_UGC_HOSTS.includes(host) ? (new URL(link).pathname.split("/").find(Boolean) ?? "") : "";
    const name = stripTags(target === "blog" ? (d.blogname ?? "") : target === "cafe" ? (d.cafename ?? "") : firstPath);
    out.push({
      title,
      description: clean(d.contents ?? "").slice(0, 1000),
      link,
      // 블로그·카페는 같은 사이트(blog.naver.com)에 여러 사람이 쓰므로 이름까지 붙여 따로 센다
      publisher: name ? `${host}/${name}` : host,
      date: kstDate(pub),
      kind: target === "web" && !ugcHost ? "web" : "ugc",
      channel: target === "web" && ugcHost ? (host.includes("cafe") ? "카페" : "블로그") : CHANNEL[target],
    });
  }
  return out;
}

/** HTTP 오류 → 사람이 읽을 진단 문구 */
export function daumErrorMessage(name: string, status: number, detail = ""): string {
  const why =
    status === 401
      ? "REST API 키가 맞지 않음 (GitHub Secrets의 KAKAO_REST_API_KEY 확인)"
      : status === 403
        ? "이 앱에서 검색 API를 쓸 수 없음 (카카오 Developers 앱 설정·권한 확인)"
        : status === 429
          ? "호출 한도 초과 (오늘 할당량을 다 썼을 수 있음)"
          : status === 400
            ? "요청 형식 오류"
            : "";
  return `${name} HTTP ${status}${why ? `: ${why}` : ""}${detail ? ` (${detail.slice(0, 80)})` : ""}`;
}

/**
 * 카카오 검색 API 하나 (웹·블로그·카페 중). 최신순 50건, 1쪽만.
 * 401·403·429는 같은 실행에서 다시 요청해도 소용없으므로, 그 뒤 검색은 요청 없이 같은 오류로 끝낸다.
 * 응답 없음·서버 오류가 DAUM_MAX_CONSECUTIVE_FAILURES번 연달아 나도 그 뒤로는 쓰지 않는다.
 */
export function daumSearch(apiKey: string, target: DaumTarget): NewsSearch {
  const name = LABEL[target];
  let stopped: string | undefined;
  let failures = 0;
  const failed = (msg: string) => {
    if (++failures >= DAUM_MAX_CONSECUTIVE_FAILURES) stopped = `${msg} (${failures}회 연속)`;
    return new Error(msg);
  };
  return {
    name,
    async search(query) {
      if (stopped) throw new Error(`${stopped} · 이후 요청 생략`);
      const url = `https://dapi.kakao.com/v2/search/${target}?query=${encodeURIComponent(query)}&sort=recency&size=${DAUM_PAGE_SIZE}&page=1`;
      let res: Response;
      try {
        res = await fetchWithRetry(url, { headers: { Authorization: `KakaoAK ${apiKey}` } }, DAUM_TIMEOUT_MS);
      } catch (err) {
        throw failed(`${name} 응답 없음 (${err instanceof Error ? err.message : String(err)})`.slice(0, 160));
      }
      if (!res.ok) {
        let detail = "";
        try {
          const b = (await res.json()) as { message?: string; msg?: string; errorType?: string };
          detail = b.message ?? b.msg ?? b.errorType ?? "";
        } catch {}
        const msg = daumErrorMessage(name, res.status, detail);
        if (res.status === 401 || res.status === 403 || res.status === 429) stopped = msg;
        if (res.status >= 500) throw failed(msg);
        throw new Error(msg);
      }
      failures = 0;
      return parseDaumSearch(await res.json(), target);
    },
  };
}

/** 웹·블로그·카페 검색원 세 개 (키가 없으면 빈 목록 = 쓰지 않음) */
export function daumSources(apiKey: string | undefined): NewsSearch[] {
  const key = apiKey?.trim();
  if (!key) return [];
  return (["web", "blog", "cafe"] as const).map((t) => daumSearch(key, t));
}
