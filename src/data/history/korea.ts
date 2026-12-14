import type { HistoryEntry } from "./types";

/**
 * 국내 브랜드 과거 일정 (2022~2026, 조사 기준일 2026-12-04).
 * 근거는 웹 검색 결과(기사 제목·본문 발췌)이며 조사 환경에서 원문 페이지는 열지 못했다.
 * sourceUrl은 해당 회차를 보도한 것으로 검색에서 확인된 글이고, 일부는 검색 요약을 통해서만 확인했다.
 *
 * 범위 (brandId 시리즈: 수집한 연도)
 * - oliveyoung 올영세일: 2022~2026 매 분기 20회 (올영데이는 제외). 2023-03·06, 2026-06은 블로그 근거뿐
 * - musinsa 무진장 겨울 2022~2026 / 무진장 여름 2023~2026 (2022 여름은 같은 이름의 행사를 못 찾음)
 * - 29cm 이구위크 여름·겨울 2023~2026 (2022는 기간 못 찾음)
 * - 11st 그랜드십일절 11월 2022~2026 / 5월 2025·2026 (5월 개최는 2025년부터)
 * - gmarket 빅스마일데이 11월·5월 2022~2026 / 월첫세일 2026-07 신설 후 2회
 * - ssg 쓱데이 2022~2026
 * - coupang 쿠가세 2025~2026 (2025-05 첫 개최) / 쿠패세 2025-11, 2026-06만 확인
 * - kurly 컬리푸드페스타 2023~2026 / 컬리뷰티페스타 2024~2026 (오프라인 행사)
 * - ohou 집요한세일 블랙프라이데이 2025·2026
 * - lotteshopping 겨울·여름 정기세일 2022~2026, 봄 2024~2026, 가을 2024 / hyundaidept 겨울(더 세일) 2022~2026
 * - ably 에이블리 블랙프라이데이 2024~2026
 * - zigzag 여름·겨울 직잭팟 2026 / uniqlo 감사제 여름·겨울 2026 / naver 넾다세일 상·하반기 2026 (2026-12-14 추가, 확인된 회차만)
 * - nike 블랙프라이데이 멤버 세일 2026 (블로그 근거만 확인). 4·7월 멤버 세일은 시점·이름이 해마다 달라 이력에 넣지 않고 패턴으로만 둔다
 * - zara 시즌오프는 종료일을 공지하지 않아(재고 소진 시까지) 이력에 넣지 않고 패턴으로만 둔다
 * 못 찾은 해는 넣지 않았다. 정렬: brandId, series, start.
 */
export const HISTORY_KOREA: HistoryEntry[] = [
  { brandId: "11st", series: "그랜드십일절", start: "2022-11-01", end: "2022-11-11", sourceUrl: "https://economist.co.kr/article/view/ecn202211140112", confidence: "press" },
  { brandId: "11st", series: "그랜드십일절", start: "2023-11-01", end: "2023-11-11", sourceUrl: "https://zdnet.co.kr/view/?no=20231101091245", confidence: "press" },
  { brandId: "11st", series: "그랜드십일절", start: "2024-11-01", end: "2024-11-11", sourceUrl: "https://www.fnnews.com/news/202410310915223227", confidence: "press" },
  { brandId: "11st", series: "그랜드십일절", start: "2025-11-01", end: "2025-11-11", sourceUrl: "https://www.segye.com/newsView/20251101502118", confidence: "press" },
  { brandId: "11st", series: "그랜드십일절", start: "2026-11-01", end: "2026-11-11", sourceUrl: "https://zdnet.co.kr/view/?no=20261029165428", confidence: "press" },
  { brandId: "11st", series: "그랜드십일절 (5월)", start: "2025-05-07", end: "2025-05-17", sourceUrl: "https://zdnet.co.kr/view/?no=20250506204912", confidence: "press", note: "5월 개최는 2025년이 처음. 뉴스1만 5/6~16으로 보도, 다수 보도와 11번가 자료는 5/7~17" },
  { brandId: "11st", series: "그랜드십일절 (5월)", start: "2026-05-06", end: "2026-05-16", sourceUrl: "https://zdnet.co.kr/view/?no=20260504082919", confidence: "press" },
  { brandId: "29cm", series: "이구위크 겨울", start: "2023-11-13", end: "2023-11-22", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2023-1113", confidence: "official", note: "당시 보도에는 '이굿위크'로 표기" },
  { brandId: "29cm", series: "이구위크 겨울", start: "2024-11-04", end: "2024-11-14", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2024-1104-29week", confidence: "official" },
  { brandId: "29cm", series: "이구위크 겨울", start: "2025-11-03", end: "2025-11-13", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2025-1105-29cm", confidence: "official" },
  { brandId: "29cm", series: "이구위크 겨울", start: "2026-11-09", end: "2026-11-19", sourceUrl: "https://www.fnnews.com/news/202611060854382101", confidence: "press" },
  { brandId: "29cm", series: "이구위크 여름", start: "2023-06-07", end: "2023-06-20", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2023-0530", confidence: "official", note: "당시 보도에는 '이굿위크'로 표기" },
  { brandId: "29cm", series: "이구위크 여름", start: "2024-06-10", end: "2024-06-19", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2024-0607", confidence: "official" },
  { brandId: "29cm", series: "이구위크 여름", start: "2025-06-04", end: "2025-06-14", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2025-0530-29cm", confidence: "official" },
  { brandId: "29cm", series: "이구위크 여름", start: "2026-06-01", end: "2026-06-11", sourceUrl: "https://www.fnnews.com/news/202606010832010624", confidence: "press" },
  { brandId: "ably", series: "에이블리 블랙프라이데이", start: "2024-11-18", end: "2024-12-02", sourceUrl: "https://www.etoday.co.kr/news/view/2419874", confidence: "press" },
  { brandId: "ably", series: "에이블리 블랙프라이데이", start: "2025-11-17", end: "2025-12-03", sourceUrl: "https://fanplus.co.kr/community/misc/120440840", confidence: "secondary", note: "커뮤니티 게시글만 확인" },
  { brandId: "ably", series: "에이블리 블랙프라이데이", start: "2026-11-16", end: "2026-12-03", sourceUrl: "https://www.wikitree.co.kr/articles/1174916", confidence: "press", note: "2025년부터 '에블프'로 개칭" },
  { brandId: "coupang", series: "쿠가세", start: "2025-05-12", end: "2025-05-20", sourceUrl: "https://sateconomy.co.kr/news/view/1065580657390131", confidence: "press", note: "첫 개최. 시작일은 '12일 밝혔다' 발표일 기준(종료 5/20은 보도 확인)" },
  { brandId: "coupang", series: "쿠가세", start: "2025-10-27", end: "2025-11-09", sourceUrl: "https://www.kfenews.co.kr/news/articleView.html?idxno=647913", confidence: "press" },
  { brandId: "coupang", series: "쿠가세", start: "2026-04-27", end: "2026-05-10", sourceUrl: "https://news.coupang.com/archives/61707/", confidence: "official" },
  { brandId: "coupang", series: "쿠가세", start: "2026-10-12", end: "2026-10-25", sourceUrl: "https://foxcg.com/coupang-kugase-sale", confidence: "secondary", note: "블로그 정리(10/12~25)만 확인" },
  { brandId: "coupang", series: "쿠패세", start: "2025-11-10", end: "2025-11-16", sourceUrl: "https://www.newsis.com/view/NISX20251109_0003395507", confidence: "press" },
  { brandId: "coupang", series: "쿠패세", start: "2026-06-15", end: "2026-06-21", sourceUrl: "https://news.coupang.com/archives/63522/", confidence: "official" },
  { brandId: "gmarket", series: "빅스마일데이", start: "2022-10-31", end: "2022-11-11", sourceUrl: "https://www.dailian.co.kr/news/view/1166640/", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이", start: "2023-11-06", end: "2023-11-19", sourceUrl: "https://economist.co.kr/article/view/ecn202311050008", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이", start: "2024-11-01", end: "2024-11-10", sourceUrl: "https://www.newsis.com/view/NISX20241101_0002942565", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이", start: "2025-11-01", end: "2025-11-11", sourceUrl: "https://www.heraldk.com/article/2025101113000025137", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이", start: "2026-11-02", end: "2026-11-13", sourceUrl: "https://www.etnews.com/20261102000114", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이 (5월)", start: "2022-05-16", end: "2022-05-27", sourceUrl: "https://segye.com/view/20220511510691", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이 (5월)", start: "2023-05-08", end: "2023-05-19", sourceUrl: "https://byline.network/2023/05/9-153/", confidence: "press", endEstimated: true, note: "시작일(5/8)은 보도 확인, 종료일은 '12일간 진행' 보도로 산출" },
  { brandId: "gmarket", series: "빅스마일데이 (5월)", start: "2024-05-07", end: "2024-05-20", sourceUrl: "https://news.bizwatch.co.kr/article/consumer/2024/04/16/0015", confidence: "press" },
  { brandId: "gmarket", series: "빅스마일데이 (5월)", start: "2025-05-07", end: "2025-05-13", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2025/05/07/2025050700357.amp.html", confidence: "press", endEstimated: true, note: "시작일은 기사로 확인, 종료일(5/13)은 G마켓 이벤트 페이지 표기(5.7~5.13)에 의존 — 본행사 종료일과 같은지 재확인 필요" },
  { brandId: "gmarket", series: "빅스마일데이 (5월)", start: "2026-05-06", end: "2026-05-19", sourceUrl: "https://www.ddaily.co.kr/page/view/2026050810392629422", confidence: "press" },
  { brandId: "gmarket", series: "월첫세일", start: "2026-07-01", end: "2026-07-05", sourceUrl: "https://www.etnews.com/20260701000229", confidence: "press", note: "2026-07 신설(기존 G락페 개편), 매월 1~5일" },
  { brandId: "gmarket", series: "월첫세일", start: "2026-10-01", end: "2026-10-05", sourceUrl: "https://v.daum.net/v/20261001083901740", confidence: "press" },
  { brandId: "hyundaidept", series: "겨울 정기세일 (더 세일)", start: "2022-11-18", end: "2022-12-04", sourceUrl: "https://www.ajunews.com/view/20221116100223633", confidence: "press" },
  { brandId: "hyundaidept", series: "겨울 정기세일 (더 세일)", start: "2023-11-17", end: "2023-12-03", sourceUrl: "https://www.etoday.co.kr/news/view/2302492", confidence: "press" },
  { brandId: "hyundaidept", series: "겨울 정기세일 (더 세일)", start: "2024-11-15", end: "2024-12-01", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2024/11/12/2024111200348.amp.html", confidence: "press" },
  { brandId: "hyundaidept", series: "겨울 정기세일 (더 세일)", start: "2025-11-14", end: "2025-11-30", sourceUrl: "https://v.daum.net/v/20251113081827638", confidence: "press", endEstimated: true, note: "종료일 미확인 — 통상 17일간 기준으로 추정(보도 간 시작일 11/13~14 혼재)" },
  { brandId: "hyundaidept", series: "겨울 정기세일 (더 세일)", start: "2026-11-13", end: "2026-11-29", sourceUrl: "https://zdnet.co.kr/view?no=20261110090057", confidence: "press" },
  { brandId: "kurly", series: "컬리뷰티페스타", start: "2024-10-10", end: "2024-10-13", sourceUrl: "https://news.mtn.co.kr/news-detail/2024101413501690125", confidence: "press", note: "첫 오프라인 행사(DDP)" },
  { brandId: "kurly", series: "컬리뷰티페스타", start: "2025-10-30", end: "2025-11-02", sourceUrl: "https://byline.network/2025/10/31_kurly/", confidence: "press" },
  { brandId: "kurly", series: "컬리뷰티페스타", start: "2026-11-12", end: "2026-11-15", sourceUrl: "https://www.fnnews.com/news/202611121636312476", confidence: "press" },
  { brandId: "kurly", series: "컬리푸드페스타", start: "2023-07-06", end: "2023-07-09", sourceUrl: "https://byline.network/2023/06/13-279", confidence: "press", note: "첫 개최(7월, DDP)" },
  { brandId: "kurly", series: "컬리푸드페스타", start: "2024-12-19", end: "2024-12-22", sourceUrl: "https://byline.network/2024/11/18_291827/", confidence: "press" },
  { brandId: "kurly", series: "컬리푸드페스타", start: "2025-12-18", end: "2025-12-21", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2025/12/18/2025121800252.html", confidence: "press" },
  { brandId: "kurly", series: "컬리푸드페스타", start: "2026-12-17", end: "2026-12-20", sourceUrl: "https://www.viva100.com/article/20261126500136", confidence: "press", note: "예정 행사(2026-11-26 발표, 조사 기준일 2026-12-04에는 시작 전)" },
  { brandId: "lotteshopping", series: "가을 정기세일", start: "2024-09-27", end: "2024-10-13", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2024/09/23/2024092300298.html", confidence: "press" },
  { brandId: "lotteshopping", series: "겨울 정기세일", start: "2022-11-18", end: "2022-12-04", sourceUrl: "https://www.etoday.co.kr/news/view/2192786", confidence: "press" },
  { brandId: "lotteshopping", series: "겨울 정기세일", start: "2023-11-17", end: "2023-12-03", sourceUrl: "https://www.etoday.co.kr/news/view/2302296", confidence: "press" },
  { brandId: "lotteshopping", series: "겨울 정기세일", start: "2024-11-15", end: "2024-12-01", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2024/11/12/2024111200348.amp.html", confidence: "press" },
  { brandId: "lotteshopping", series: "겨울 정기세일", start: "2025-11-14", end: "2025-11-30", sourceUrl: "https://v.daum.net/v/20251113081827638", confidence: "press", endEstimated: true, note: "종료일 미확인 — 통상 17일간 기준으로 추정(보도 간 시작일 11/13~14 혼재)" },
  { brandId: "lotteshopping", series: "겨울 정기세일", start: "2026-11-13", end: "2026-11-29", sourceUrl: "https://zdnet.co.kr/view?no=20261110090057", confidence: "press" },
  { brandId: "lotteshopping", series: "봄 정기세일", start: "2024-03-29", end: "2024-04-14", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2024/03/22/2024032200302.amp.html", confidence: "press", note: "'슈퍼 피버'" },
  { brandId: "lotteshopping", series: "봄 정기세일", start: "2025-03-28", end: "2025-04-13", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2025/03/25/2025032500366.amp.html", confidence: "press", note: "'스프링 세일'" },
  { brandId: "lotteshopping", series: "봄 정기세일", start: "2026-03-27", end: "2026-04-05", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2026/03/24/2026032400397.amp.html", confidence: "press", note: "'스프링 세일' (이전보다 짧음)" },
  { brandId: "lotteshopping", series: "여름 정기세일", start: "2022-06-24", end: "2022-07-10", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2022/06/20/2022062000211.html", confidence: "press" },
  { brandId: "lotteshopping", series: "여름 정기세일", start: "2023-06-23", end: "2023-07-09", sourceUrl: "https://news.tf.co.kr/read/ogmeta/2025970.htm", confidence: "press", note: "뉴시스 계열 보도 요약 기준(원문 미열람), 롯데는 '시즌 오프'로 표기" },
  { brandId: "lotteshopping", series: "여름 정기세일", start: "2024-06-21", end: "2024-07-07", sourceUrl: "https://newspim.com/news/view/20240617000995", confidence: "press" },
  { brandId: "lotteshopping", series: "여름 정기세일", start: "2025-06-27", end: "2025-07-13", sourceUrl: "https://www.segye.com/newsView/20250630500465", confidence: "press" },
  { brandId: "lotteshopping", series: "여름 정기세일", start: "2026-06-26", end: "2026-07-12", sourceUrl: "https://www.heraldk.com/article/2026062315480279263", confidence: "press" },
  { brandId: "musinsa", series: "무진장 겨울", start: "2022-11-14", end: "2022-11-23", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2022-1115", confidence: "official", note: "당시 이름은 '무진장 블랙프라이데이'" },
  { brandId: "musinsa", series: "무진장 겨울", start: "2023-11-22", end: "2023-12-03", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2023-1122", confidence: "official" },
  { brandId: "musinsa", series: "무진장 겨울", start: "2024-11-24", end: "2024-12-04", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2024-1122", confidence: "official" },
  { brandId: "musinsa", series: "무진장 겨울", start: "2025-11-16", end: "2025-11-26", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2025-1114", confidence: "official" },
  { brandId: "musinsa", series: "무진장 겨울", start: "2026-11-22", end: "2026-12-02", sourceUrl: "https://foxcg.com/musinsa-sale-coupon-guide/", confidence: "secondary", note: "가이드 글(11/22 오픈)과 검색 요약의 무신사 안내가 일치, 언론 원문은 미확인" },
  { brandId: "musinsa", series: "무진장 여름", start: "2023-06-22", end: "2023-07-01", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2023-0622", confidence: "official" },
  { brandId: "musinsa", series: "무진장 여름", start: "2024-06-23", end: "2024-07-03", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2024-0620", confidence: "official" },
  { brandId: "musinsa", series: "무진장 여름", start: "2025-06-15", end: "2025-06-25", sourceUrl: "https://isplus.com/article/view/isp202506150044", confidence: "press" },
  { brandId: "musinsa", series: "무진장 여름", start: "2026-06-14", end: "2026-06-24", sourceUrl: "https://newsroom.musinsa.com/newsroom-menu/2026-0612-01", confidence: "official" },
  { brandId: "naver", series: "넾다세일 (상반기)", start: "2026-06-22", end: "2026-07-05", sourceUrl: "https://www.etnews.com/20260619000029", confidence: "press" },
  { brandId: "naver", series: "넾다세일 (하반기)", start: "2026-10-26", end: "2026-11-08", sourceUrl: "https://www.fnnews.com/news/202610260921105626", confidence: "press" },
  { brandId: "nike", series: "블랙프라이데이 멤버 세일", start: "2026-11-17", end: "2026-11-23", sourceUrl: "https://tjinmoney.com/nike-black-friday-2026/", confidence: "secondary", note: "나이키코리아 고객센터 안내를 인용한 블로그만 확인, 언론·공식 원문은 못 찾음" },
  { brandId: "ohou", series: "집요한세일 블랙프라이데이", start: "2025-11-17", end: "2025-11-30", sourceUrl: "https://www.ftoday.co.kr/news/articleView.html?idxno=369777", confidence: "press" },
  { brandId: "ohou", series: "집요한세일 블랙프라이데이", start: "2026-11-16", end: "2026-11-30", sourceUrl: "https://byline.network/2026/11/16_2912773/", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2022-03-03", end: "2022-03-09", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2022/03/02/2022030200047.html", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2022-06-02", end: "2022-06-08", sourceUrl: "https://newstomato.com/ReadNews.aspx?no=1126808", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2022-09-01", end: "2022-09-07", sourceUrl: "https://www.kpinews.kr/newsView/179548895404036&dt=m", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2022-12-01", end: "2022-12-07", sourceUrl: "https://www.dailian.co.kr/news/view/1178858/", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2023-03-02", end: "2023-03-08", sourceUrl: "https://brunch.co.kr/@jungrnii/61", confidence: "secondary", note: "블로그 회고글(2023년 3월 빅세일 3/2-3/8)만 확인, 언론·공식 근거 못 찾음" },
  { brandId: "oliveyoung", series: "올영세일", start: "2023-06-01", end: "2023-06-07", sourceUrl: "https://usefullyinform.com/entry/2023%EB%85%84-6%EC%9B%94-%EC%98%AC%EC%98%81%EC%84%B8%EC%9D%BC-%EC%B5%9C%EB%8C%80-70-%EC%98%AC%EB%A6%AC%EB%B8%8C%EC%98%81-%EB%B9%85%EC%84%B8%EC%9D%BC-%ED%95%A0%EC%9D%B8-%EC%A0%95%EB%B3%B4-%EC%B4%9D%EC%A0%95%EB%A6%AC", confidence: "secondary", note: "블로그만 확인(6/1~6/7), 언론·공식 근거 못 찾음" },
  { brandId: "oliveyoung", series: "올영세일", start: "2023-08-31", end: "2023-09-06", sourceUrl: "https://newspim.com/news/view/20230831000207", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2023-11-30", end: "2023-12-06", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2023/12/07/2023120700011.html", confidence: "press", note: "종료(12/6)는 뉴데일리 보도, 시작(11/30)은 블로그 정리와 일치" },
  { brandId: "oliveyoung", series: "올영세일", start: "2024-03-01", end: "2024-03-07", sourceUrl: "https://byline.network/2024/02/29_oliveyoung", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2024-05-31", end: "2024-06-06", sourceUrl: "https://www.fnnews.com/news/202405300946228914", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2024-08-30", end: "2024-09-05", sourceUrl: "https://byline.network/2024/08/28_91277", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2024-12-01", end: "2024-12-07", sourceUrl: "https://www.news-wa.com/amp/life/issues/2024/12/01/20241201500004", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2025-03-01", end: "2025-03-07", sourceUrl: "https://www.news-wa.com/amp/life/issues/2025/03/01/20250301500001", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2025-05-31", end: "2025-06-06", sourceUrl: "https://isplus.com/article/view/isp202505300035", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2025-08-29", end: "2025-09-04", sourceUrl: "https://www.smarttoday.co.kr/ko-kr/articles/89692", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2025-11-30", end: "2025-12-06", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2025/11/28/2025112800045.amp.html", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2026-03-01", end: "2026-03-07", sourceUrl: "https://www.khan.co.kr/article/202602271508011/", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2026-05-31", end: "2026-06-06", sourceUrl: "https://gov.bestnews01.com/2026/05/oliveyoung-June-sale.html", confidence: "secondary", note: "블로그 정리(5/31~6/6)만 확인, 언론 근거 못 찾음 (2025년과 같은 날짜라 재확인 필요)" },
  { brandId: "oliveyoung", series: "올영세일", start: "2026-08-30", end: "2026-09-05", sourceUrl: "https://biz.sbs.co.kr/amp/article/20000331375", confidence: "press" },
  { brandId: "oliveyoung", series: "올영세일", start: "2026-11-29", end: "2026-12-05", sourceUrl: "https://www.nocutnews.co.kr/news/6614093", confidence: "press" },
  { brandId: "ssg", series: "쓱데이", start: "2022-10-31", end: "2022-11-11", sourceUrl: "https://www.dailian.co.kr/news/view/1166640/", confidence: "press" },
  { brandId: "ssg", series: "쓱데이", start: "2023-11-13", end: "2023-11-19", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2023/10/30/2023103000139.amp.html", confidence: "press" },
  { brandId: "ssg", series: "쓱데이", start: "2024-11-01", end: "2024-11-10", sourceUrl: "https://byline.network/2024/10/21_29182773/", confidence: "press" },
  { brandId: "ssg", series: "쓱데이", start: "2025-10-30", end: "2025-11-09", sourceUrl: "https://biz.newdaily.co.kr/site/data/html/2025/10/17/2025101700335.amp.html", confidence: "press" },
  { brandId: "ssg", series: "쓱데이", start: "2026-10-30", end: "2026-11-08", sourceUrl: "https://www.ssg.com/hub/ssgday-2026-info", confidence: "official" },
  { brandId: "uniqlo", series: "감사제 (겨울)", start: "2026-11-27", end: "2026-12-10", sourceUrl: "https://www.uniqlo.com/kr/corp/pressrelease/2026/11/_uniqlo_kanshasai_26FW.html", confidence: "official", note: "2026년은 6년 만에 2주 행사 (1탄 11/27~12/3, 2탄 12/4~10)" },
  { brandId: "uniqlo", series: "감사제 (여름)", start: "2026-05-29", end: "2026-06-04", sourceUrl: "https://www.dailian.co.kr/news/view/1649516/%EC%9C%A0%EB%8B%88%ED%81%B4%EB%A1%9C-5%EC%9B%94-29%EC%9D%BC-7%EC%9D%BC%EA%B0%84-%EA%B0%90%EC%82%AC%EC%A0%9C-2026", confidence: "press" },
  { brandId: "zigzag", series: "겨울 직잭팟", start: "2026-11-16", end: "2026-12-02", sourceUrl: "https://www.fnnews.com/news/202611161329110531", confidence: "press" },
  { brandId: "zigzag", series: "여름 직잭팟", start: "2026-06-15", end: "2026-06-29", sourceUrl: "https://www.edaily.co.kr/News/Read?newsId=02164806645482048", confidence: "press" },
];
