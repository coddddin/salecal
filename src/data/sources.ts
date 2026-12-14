import { BRAND_BY_ID } from "./brands";
import type { Pattern, Source } from "./types";

type NewSource = Omit<Source, "id">;

/** 새 행사 찾기 기본 검색어: "<대표 이름> 할인 행사" */
export const discoverQuery = (alias: string) => `${alias} 할인 행사`;

/**
 * 새 행사 찾기: 브랜드 이름으로 기사를 검색해 아직 감시하지 않는 행사 이름(예: G마켓 '월첫세일')을 찾는다.
 * 언론 2곳 이상이 같은 기간을 보도하면 등록하고 그 이름을 따로 감시하는 뉴스 검색을 추가한다.
 */
const discover = (brandId: string): NewSource => {
  const b = BRAND_BY_ID[brandId];
  return {
    brandId,
    kind: "discover",
    url: b.url,
    query: discoverQuery(b.aliases?.[0] ?? b.name),
    official: false,
    enabled: true,
  };
};

/** 새 행사 찾기를 켜 두는 국내 브랜드 (브랜드당 검색 1번) */
export const DISCOVER_BRANDS = [
  "oliveyoung",
  "musinsa",
  "29cm",
  "coupang",
  "11st",
  "gmarket",
  "ohou",
  "kurly",
  "ssg",
  "lotteshopping",
  "hyundaidept",
  "ably",
  "zigzag",
  "uniqlo",
  "zara",
  "nike",
  "naver",
] as const;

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

/** 커뮤니티 감시 대상의 brandId (특정 브랜드가 아니라 글 제목에서 브랜드를 찾는다) */
export const COMMUNITY_BRAND_ID = "community";

/**
 * 커뮤니티 게시판 (핫딜·쇼핑 정보). 조기 경보용 단서로만 쓴다: 글 제목·날짜·주소(와 글 속 공식몰 링크)만 보고
 * 본문·작성자는 저장하지 않는다. robots.txt가 막으면 읽지 않고, 봇 확인(Cloudflare)·로그인 페이지는 우회하지 않는다.
 * 샌드박스에서는 이 사이트들을 열어 볼 수 없어 주소·robots.txt는 첫 수집 실행의 진단(수집 진단 탭)으로 확인한다.
 * 펨코리아·아카라이브는 수집기를 넣지 않았다 (봇 차단·약관 확인 전).
 */
const community = (site: string, url: string, extra: Partial<NewSource> = {}): NewSource => ({
  brandId: COMMUNITY_BRAND_ID,
  kind: "community",
  url,
  site,
  official: false,
  enabled: true,
  ...extra,
});

export const COMMUNITY_SOURCES: NewSource[] = [
  community("뽐뿌", "https://www.ppomppu.co.kr/rss.php?id=ppomppu"), // 뽐뿌게시판(국내 핫딜) RSS
  community("퀘이사존", "https://quasarzone.com/bbs/qb_saleinfo", {
    postPattern: "/bbs/qb_saleinfo/views/\\d+",
    enabled: false,
    note: "2026-12-07 실행에서 HTTP 403 (봇 차단) → 우회하지 않고 꺼 둠",
  }),
  community("루리웹", "https://bbs.ruliweb.com/market/board/1020/rss"), // 핫딜 게시판 RSS
  community("클리앙", "https://www.clien.net/service/board/jirum", { postPattern: "/service/board/jirum/\\d+" }), // 알뜰구매
  community("디시인사이드", "https://gall.dcinside.com/board/lists/?id=hotdeal", {
    enabled: false,
    note: "robots.txt·이용약관 확인 전까지 꺼 둠 (갤러리 주소도 확인 필요)",
  }),
];

/** 기획전 목록 주소는 샌드박스에서 열어 보지 못해 추정. 첫 수집 실행의 결과(수집 진단 탭)로 확인한다 */
const LISTING_NOTE = "첫 실행 확인 필요 (주소 추정, 샌드박스에서 열어 보지 못함)";

/**
 * 공식몰 기획전·이벤트 목록 (kind "listing"): 카드의 제목·기간에서 뉴스에 잘 안 나오는 새 행사(예: G마켓 월첫세일)를 찾는다.
 * robots.txt가 막거나 403·봇 확인·로그인이 나오면 우회하지 않고 "막힘"으로 기록한다.
 */
const listing = (brandId: string, url: string, extra: Partial<NewSource> = {}): NewSource => ({
  brandId,
  kind: "listing",
  url,
  official: true,
  enabled: true,
  note: LISTING_NOTE,
  ...extra,
});

/**
 * 2026-12-10 첫 실행에서 7곳 모두 막힘 → 기본 감시에서 뺐다 (우회하지 않음).
 * 11번가·SSG·무신사: robots.txt가 막음 / G마켓·쿠팡·올리브영: HTTP 403 / 롯데ON: 리디렉션 반복.
 * 기능(kind "listing")은 남겨 두고, 수집을 허용하는 몰은 관리 화면에서 직접 추가한다
 */
export const LISTING_SOURCES_BLOCKED: NewSource[] = [
  listing("gmarket", "https://www.gmarket.co.kr/n/event"),
  listing("11st", "https://www.11st.co.kr/browsing/Event.tmall"),
  listing("ssg", "https://www.ssg.com/event/eventMain.ssg"),
  listing("lotteon", "https://www.lotteon.com/p/display/main/event"),
  // 쿠팡 홈페이지는 데이터센터 IP에 403이었다 (막히면 우회하지 않고 막힘으로 남김)
  listing("coupang", "https://www.coupang.com/np/campaigns", { note: `${LISTING_NOTE} · 홈페이지는 403이었음` }),
  listing("oliveyoung", "https://www.oliveyoung.co.kr/store/main/getEventList.do"),
  // 무신사는 화면을 자바스크립트로 그려 브라우저로 연다
  listing("musinsa", "https://www.musinsa.com/campaign", { render: true }),
];

/**
 * 기본 감시 목록.
 * - Steam: 공식 일정 페이지
 * - 공식 뉴스룸(무신사·29CM 공용, 쿠팡): 보도자료 본문에 기간이 글자로 있음
 * - 뉴스 검색: 대표 정기 세일 이름
 * - 새 행사 찾기: 국내 브랜드마다 "<브랜드> 할인 행사" 검색 1번 (처음 보는 행사 이름 발견용)
 * - 커뮤니티 단서: 핫딜 게시판 (COMMUNITY_SOURCES, 혼자서는 확정하지 않음)
 * - 공식몰 기획전·이벤트 목록: 뉴스에 잘 안 나오는 몰 자체 행사 찾기 (LISTING_SOURCES_BLOCKED: 첫 실행에서 전부 막혀 기본 감시에서 뺌)
 * - 쿠팡 홈페이지는 봇 차단(403)이라 넣지 않음
 */
export const DEFAULT_SOURCES: NewSource[] = [
  { brandId: "steam", url: "https://partner.steamgames.com/doc/marketing/upcoming_events?l=english", official: true, enabled: true },
  { ...newsroom("musinsa", MUSINSA_NEWSROOM_URL, "무진장"), render: true }, // 목록이 자바스크립트로 그려짐
  { ...newsroom("29cm", MUSINSA_NEWSROOM_URL, "이구위크"), render: true },
  { ...newsroom("coupang", COUPANG_NEWSROOM_URL, "쿠가세"), render: true }, // 403이 잦아 브라우저로
  { ...newsroom("coupang", COUPANG_NEWSROOM_URL, "쿠패세"), render: true },
  // CJ 뉴스룸(올리브영 모회사 공식 보도자료, WordPress 검색): 예) "1일부터 연말 결산 올영세일, 최대 70% 할인"
  // robots.txt가 수집을 막아 꺼 둠 (공식 출처라 정책이 바뀌면 다시 켤 가치가 있음)
  { ...newsroom("oliveyoung", "https://cjnews.cj.net/?s={q}", "올영세일"), render: true, enabled: false },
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
  news("ssg", "https://www.ssg.com", "쓱데이"),
  news("lotteshopping", "https://www.lotteshopping.com", "롯데백화점 정기세일"),
  news("hyundaidept", "https://www.ehyundai.com", "현대백화점 더 세일"),
  news("ably", "https://a-bly.com", "에이블리 블랙프라이데이"),
  news("amazon", "https://www.amazon.com", "프라임 빅 딜 데이"),
  news("epic", "https://store.epicgames.com", "에픽게임즈 메가 세일"),
  news("epic", "https://store.epicgames.com", "에픽게임즈 홀리데이 세일"),
  news("playstation", "https://store.playstation.com", "데이즈 오브 플레이"),
  // 아래 5개 브랜드는 공식 공지 페이지 감시 없이 뉴스 검색 + 새 행사 찾기(discover)로 수집한다.
  // 공식몰 목록 페이지는 robots.txt·403 여부를 확인하지 못해 넣지 않았다 (막힌 목록은 LISTING_SOURCES_BLOCKED 참고).
  news("zigzag", "https://zigzag.kr", "직잭팟"),
  news("uniqlo", "https://www.uniqlo.com/kr/ko", "유니클로 감사제"),
  news("zara", "https://www.zara.com/kr", "자라 세일"),
  news("nike", "https://www.nike.com/kr", "나이키 블랙프라이데이"),
  news("nike", "https://www.nike.com/kr", "나이키 멤버 세일"),
  news("naver", "https://shopping.naver.com", "넾다세일"),
  ...DISCOVER_BRANDS.map(discover),
  ...COMMUNITY_SOURCES,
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
const TUE = 2;
const WED = 3;
const THU = 4;
const FRI = 5;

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
  // 쓱데이(신세계그룹): 2023-11-13~19, 2024-11-01~10, 2025-10-30~11-09, 2026-10-30~11-08 → 10월 30일 무렵, 10일간 (2023은 늦어 제외)
  p("ssg", "쓱데이", 10, 30, 10, "https://www.ssg.com/hub/ssgday-2026-info"),
  // 백화점 겨울 정기세일: 2024-11-15(금)~12/1, 2025-11-14(금)~, 2026-11-13(금)~29 → 11월 중순 금요일, 17일간 (롯데·현대 동일)
  p("lotteshopping", "겨울 정기세일", 11, 14, 17, "https://zdnet.co.kr/view?no=20261110090057", FRI),
  p("hyundaidept", "겨울 정기세일 (더 세일)", 11, 14, 17, "https://zdnet.co.kr/view?no=20261110090057", FRI),
  // 롯데백화점 여름 정기세일: 2024-06-21(금)~07-07, 2025-06-27(금)~07-13, 2026-06-26(금)~07-12 → 6월 말 금요일, 17일간
  p("lotteshopping", "여름 정기세일", 6, 24, 17, "https://www.heraldk.com/article/2026062315480279263", FRI),
  // 에이블리 블랙프라이데이(에블프): 2024-11-18(월)~12/2, 2025-11-17(월)~12/3, 2026-11-16(월)~12/3 → 11월 셋째 주 월요일
  p("ably", "에이블리 블랙프라이데이", 11, 17, 17, "https://www.wikitree.co.kr/articles/1174916", MON),
  // 아마존 프라임 빅 딜 데이: 2023-10-10, 2024-10-08, 2025-10-07, 2026-10-06 (모두 화요일, 이틀간)
  p("amazon", "프라임 빅 딜 데이", 10, 7, 2, "https://www.aboutamazon.com/md/news/retail/amazon-prime-big-deals-day-2026-when-october-6-7", TUE),
  // 에픽게임즈 메가 세일: 2024-05-16, 2025-05-15, 2026-05-14 (모두 목요일, 약 4주)
  p("epic", "에픽게임즈 메가 세일", 5, 15, 28, "https://store.epicgames.com/news/epic-games-store-mega-sale-2025", THU),
  // 에픽게임즈 홀리데이 세일: 2024-12-12~2025-01-09, 2025-12-11~2026-01-08 (모두 목요일, 약 4주)
  p("epic", "에픽게임즈 홀리데이 세일", 12, 11, 29, "https://store.epicgames.com/news/epic-games-store-holiday-sale-2024-buyers-guide", THU),
  // 플레이스테이션 데이즈 오브 플레이: 2024-05-29, 2025-05-28~06-11, 2026-05-27~06-10 (모두 수요일, 15일간)
  p("playstation", "데이즈 오브 플레이", 5, 28, 15, "https://blog.playstation.com/2025/05/27/celebrate-days-of-play-2025-starting-on-may-28/", WED),
  // 지그재그 여름 직잭팟: 2026-06-15~29 (15일간). 2025년은 6/17~30으로 시작 요일이 달라 요일 규칙은 두지 않음
  p("zigzag", "여름 직잭팟", 6, 15, 15, "https://www.edaily.co.kr/News/Read?newsId=02164806645482048"),
  // 지그재그 겨울 직잭팟(블프): 2025-11-17(월)~12/1, 2026-11-16(월)~12/2 → 11월 중순 월요일, 약 17일간
  p("zigzag", "겨울 직잭팟", 11, 16, 17, "https://www.fnnews.com/news/202611161329110531", MON),
  // 유니클로 여름 감사제: 2026-05-29(금)~06-04, 7일간. 5월 말 금요일 시작
  p("uniqlo", "감사제 (여름)", 5, 29, 7, "https://www.dailian.co.kr/news/view/1649516/%EC%9C%A0%EB%8B%88%ED%81%B4%EB%A1%9C-5%EC%9B%94-29%EC%9D%BC-7%EC%9D%BC%EA%B0%84-%EA%B0%90%EC%82%AC%EC%A0%9C-2026", FRI),
  // 유니클로 겨울 감사제: 2026-11-27(금)~12-10. 단 2026년은 6년 만에 2주 행사였고 평소에는 1주일 안팎이라 예상 기간은 7일로 둔다
  p("uniqlo", "감사제 (겨울)", 11, 27, 7, "https://www.uniqlo.com/kr/corp/pressrelease/2026/11/_uniqlo_kanshasai_26FW.html", FRI),
  // 자라 여름 시즌오프: 2026-06-24(수) 저녁 온라인 선개시, 다음 날 매장 시작. 종료일은 공지 없이 재고 소진 시까지라 예상 기간은 4주로 둔다
  p("zara", "여름 시즌오프", 6, 24, 28, "https://saleyebo.com/brand/zara/sale-summer", WED),
  // 자라 겨울 시즌오프: 2023~2025년 모두 12월 셋째 주 평일 저녁 온라인 선개시 (2025년은 12/16~17로 보도 간 하루 차이). 종료일 미공지라 예상 기간은 4주로 둔다
  p("zara", "겨울 시즌오프", 12, 17, 28, "https://saleyebo.com/brand/zara/sale-winter", WED),
  // 나이키 멤버 세일(4월): 멤버 데이즈/패밀리 위크 이름으로 4월 말~5월 초에 열렸으나 해마다 시점·이름이 달라 근거가 약하다 (2026년 패밀리 위크 4/28~5/5)
  p("nike", "멤버 세일 (4월)", 4, 28, 8, "https://saleyebo.com/brand/nike"),
  // 나이키 멤버 세일(7월): 2023년 멤버 데이즈 7/20~23, 2026년 썸머 세일 7/27~8/2로 시점이 고정되지 않아 7월 말로만 둔다
  p("nike", "멤버 세일 (7월)", 7, 27, 7, "https://halincode.com/dealstore/%EB%82%98%EC%9D%B4%ED%82%A4/"),
  // 나이키 블랙프라이데이 멤버 세일: 2026-11-17~23, 7일간 (공식 고객센터 안내를 인용한 블로그 근거)
  p("nike", "블랙프라이데이 멤버 세일", 11, 17, 7, "https://tjinmoney.com/nike-black-friday-2026/"),
  // 네이버 넾다세일 상반기: 2026-06-22~07-05, 2주간 (연 2회 상·하반기)
  p("naver", "넾다세일 (상반기)", 6, 22, 14, "https://www.etnews.com/20260619000029"),
  // 네이버 넾다세일 하반기: 2026-10-26~11-08, 2주간
  p("naver", "넾다세일 (하반기)", 10, 26, 14, "https://www.fnnews.com/news/202610260921105626"),
];
