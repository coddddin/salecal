import type { Pattern, Source } from "./types";

type NewSource = Omit<Source, "id">;

const news = (brandId: string, url: string, query: string): NewSource => ({
  brandId,
  kind: "news",
  url,
  query,
  eventName: query,
  official: false, // 뉴스는 서로 다른 출처 2곳 이상이 같은 기간을 보도해야 자동 등록
  enabled: true,
});

/**
 * 뉴스룸 목록 주소. 첫 화면은 최근 글만 보여 줘서 옛 보도자료를 못 찾았다(목록 링크 N개 중 글 0개).
 * 확인은 다음 수집 실행의 lastResult("목록 링크 N개 중 … 글 M개")로 한다 (샌드박스에서는 사이트를 못 열어 봄).
 * - 쿠팡: 워드프레스 뉴스룸이라 `?s=검색어` 검색 결과를 읽는다 ({q}는 검색어로 바뀜)
 * - 무신사·29CM: 글 주소가 /newsroom-menu/… 꼴이라 목록을 /newsroom-menu로 본다 (추정)
 */
export const COUPANG_NEWSROOM_URL = "https://news.coupang.com/?s={q}";
export const MUSINSA_NEWSROOM_URL = "https://newsroom.musinsa.com/newsroom-menu";

/** 공식 뉴스룸: 목록에서 검색어가 들어간 보도자료를 열어 본문의 기간을 읽는다 */
const newsroom = (brandId: string, url: string, query: string): NewSource => ({
  brandId,
  kind: "page",
  url,
  follow: true,
  query,
  eventName: query,
  official: true,
  enabled: true,
});

/**
 * 기본 감시 목록.
 * - Steam: 공식 일정 페이지
 * - 공식 뉴스룸(무신사·29CM 공용, 쿠팡): 보도자료 본문에 기간이 글자로 있음
 * - 뉴스 검색: 대표 정기 세일 이름
 * - 쿠팡 홈페이지는 봇 차단(403)이라 넣지 않음
 */
export const DEFAULT_SOURCES: NewSource[] = [
  { brandId: "steam", url: "https://partner.steamgames.com/doc/marketing/upcoming_events?l=english", official: true, enabled: true },
  newsroom("musinsa", MUSINSA_NEWSROOM_URL, "무진장"),
  newsroom("29cm", MUSINSA_NEWSROOM_URL, "이구위크"),
  newsroom("coupang", COUPANG_NEWSROOM_URL, "쿠가세"),
  newsroom("coupang", COUPANG_NEWSROOM_URL, "쿠패세"),
  news("oliveyoung", "https://www.oliveyoung.co.kr", "올영세일"),
  news("musinsa", "https://www.musinsa.com", "무진장"),
  news("29cm", "https://www.29cm.co.kr", "이구위크"),
  news("11st", "https://www.11st.co.kr", "그랜드십일절"),
  news("gmarket", "https://www.gmarket.co.kr", "빅스마일데이"),
  news("coupang", "https://www.coupang.com", "쿠가세"),
  news("coupang", "https://www.coupang.com", "쿠패세"),
  news("kurly", "https://www.kurly.com", "컬리푸드페스타"),
  news("kurly", "https://www.kurly.com", "컬리뷰티페스타"),
  news("ohou", "https://ohou.se", "집요한세일"),
];

const p = (
  brandId: string,
  title: string,
  month: number,
  startDay: number,
  days: number,
  sourceUrl: string,
  weekday?: number,
): Omit<Pattern, "id"> => ({ brandId, title, months: [month], startDay, days, enabled: true, sourceUrl, ...(weekday !== undefined ? { weekday } : {}) });

const SUN = 0;
const MON = 1;

/**
 * 기본 반복 패턴 (2023~2026년 실제 일정 조사 결과, 출처는 각 sourceUrl).
 * 일정이 해마다 조금씩 다르므로 '예상'으로만 쓰고, 보도·공지가 잡히면 확정으로 바뀐다.
 */
export const DEFAULT_PATTERNS: Omit<Pattern, "id">[] = [
  // 올영세일: 연 4회(3·6·9·12월) 첫 주. 2025년 3/1~7, 5/31~6/6, 8/29~9/4, 11/30~12/6
  { brandId: "oliveyoung", title: "올영세일", months: [3, 6, 9, 12], startDay: 1, days: 7, enabled: true, sourceUrl: "https://salemorning.com/sale/oliveyoung" },
  // 올영데이: 매월 25~27일
  { brandId: "oliveyoung", title: "올영데이", months: [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12], startDay: 25, days: 3, enabled: true, sourceUrl: "https://gazet.ai/news/7661" },
  // 무진장 여름: 2024-06-23(일)~, 2025-06-15(일)~25, 2026-06-14(일)~24 → 6월 중순 일요일, 11일간
  p("musinsa", "무진장 여름", 6, 15, 11, "https://www.musinsa.com/campaign/list?kind=MUJINJANG", SUN),
  // 무진장 겨울: 2023-11-22~12/3, 2024-11-24(일)~12/4, 2025-11-16(일)~26, 2026-11-22(일)~12/2 → 11월 20일 무렵 일요일, 11일간
  p("musinsa", "무진장 겨울", 11, 20, 11, "https://www.musinsa.com/campaign/list?kind=MUJINJANG", SUN),
  // 이구위크 여름: 2025-06-04~14, 2026-06-01(월)~11 → 6월 초, 11일간
  p("29cm", "이구위크 여름", 6, 2, 11, "https://www.heraldk.com/article/2026053116315469195", MON),
  // 이구위크 겨울: 2025-11-03(월)~13, 2026-11-09(월)~19 → 11월 초 월요일, 11일간
  p("29cm", "이구위크 겨울", 11, 6, 11, "https://www.fnnews.com/news/202611060854382101", MON),
  // 그랜드십일절: 11월 1~11일 (2025·2026 동일), 5월 (2026-05-06~16)
  p("11st", "그랜드십일절", 11, 1, 11, "https://zdnet.co.kr/view/?no=20261029165428"),
  p("11st", "그랜드십일절 (5월)", 5, 6, 11, "https://zdnet.co.kr/view/?no=20260504082919"),
  // 빅스마일데이: 연 2회 5월·11월 (2026-05-06~19, 2026-11-02~13)
  p("gmarket", "빅스마일데이 (5월)", 5, 6, 14, "https://www.etnews.com/20261102000114"),
  p("gmarket", "빅스마일데이", 11, 2, 12, "https://www.etnews.com/20261102000114"),
  // 쿠팡: 쿠가세(가전, 2026-04-27~05-10), 쿠패세(패션, 2026-06-15~21)
  p("coupang", "쿠가세", 4, 27, 14, "https://news.coupang.com/archives/61707/"),
  p("coupang", "쿠패세", 6, 15, 7, "https://news.coupang.com/archives/63522/"),
  // 오늘의집 집요한세일 블랙프라이데이: 2025-11-17(월)~30, 2026-11-16(월)~30
  p("ohou", "집요한세일 블랙프라이데이", 11, 16, 15, "https://www.ftoday.co.kr/news/articleView.html?idxno=369777", MON),
];
