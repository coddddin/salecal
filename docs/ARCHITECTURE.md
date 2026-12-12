# 세일캘린더 설계 노트

## 참고한 오픈소스

| 용도 | 프로젝트 | 라이선스 | 쓰는 방식 |
|---|---|---|---|
| UI 컴포넌트 | [shadcn/ui](https://ui.shadcn.com) + [Radix UI](https://www.radix-ui.com) | MIT | 버튼·시트를 shadcn 구조 그대로 `src/components/ui`에 둠 |
| 달력 구조 참고 | [lramos33/big-calendar](https://github.com/lramos33/big-calendar) | MIT | 월/주/일/아젠다 뷰 구조 참고. 그 프로젝트는 시간 단위 일정용이라, 여러 날 걸친 세일용 **가로 막대 + 레인 배치**는 `src/lib/calendar.ts`에 새로 작성 |
| 대안 달력 엔진 | [Schedule-X](https://github.com/schedule-x/schedule-x) | MIT (코어) | 주/일 보기나 드래그가 필요해지면 검토 |
| 페이지 변경 감지 | [changedetection.io](https://github.com/dgtlmoon/changedetection.io) | Apache-2.0 | 각 쇼핑몰 공지/이벤트 페이지 감시 → 웹훅으로 후보 일정 생성 (아래 파이프라인) |
| 폰트 | [Pretendard](https://github.com/orioncactus/pretendard) | OFL | 한글 UI 기본 폰트 |

디자인 톤: 다크 = Higgsfield 계열(검정 + 라임 포인트), 라이트 = Figma 계열(밝은 회색, 인디고 포인트). 색은 모두 `globals.css`의 토큰으로 관리. 화면을 그대로 베끼지 않고 분위기만 참고.

## Firebase 구성

```
Firestore
  brands/{brandId}        이름, 카테고리, 공식 URL, 감시할 공지 URL 목록
  events/{eventId}        SaleEvent (src/data/types.ts) — 화면이 읽는 확정/예상 일정
  candidates/{id}         수집기가 만든 미승인 후보 (원문 링크, 추출 결과, 신뢰도)
  reports/{id}            사용자 제보
  users/{uid}             구독 브랜드, 알림 채널, FCM 토큰
Auth                      Google / 카카오(OIDC) 로그인
Cloud Functions
  ingestWebhook (HTTP)    changedetection.io 알림 수신 → LLM으로 날짜·행사명 추출 → candidates 저장
  approveCandidate        관리자 승인 시 events에 반영, 예상→확정 전환
  notifyScheduler (cron)  매일 오전: 시작 D-1, 종료 D-1 이벤트를 구독자에게 FCM 푸시
  predictNext (cron, 월 1회)  지난해 일정으로 다음 회차 "예상" 이벤트 생성
Hosting                   Firebase App Hosting (Next.js 지원)
```

## 정보 최신화 파이프라인

1. **예상 일정**: `predictNext`가 과거 회차로 다음 일정을 `status: expected`로 미리 만든다.
2. **감시**: changedetection.io(셀프호스팅)가 브랜드별 공지 페이지를 하루 1~2회 확인한다. 바뀐 내용이 있으면 `ingestWebhook`을 호출한다.
3. **추출**: 바뀐 본문에서 LLM이 `{행사명, 시작일, 종료일}`을 JSON으로 뽑아 `candidates`에 저장한다.
4. **승인**: 관리자 화면에서 사람이 확인하고 승인하면 `events`가 갱신되고 `verifiedAt`이 기록된다. 예상이 확정으로 바뀌면 구독자에게 알림을 보낸다.
5. **제보**: 사용자가 보낸 `reports`도 같은 승인 대기열로 들어간다.

원칙: 상품 데이터를 대량으로 수집하지 않는다. 날짜·행사명·링크 같은 사실 정보만 다루고, 모든 일정에 출처 링크를 남긴다.

## 자동 수집 (현재 구현, 무료)

```
GitHub Actions (.github/workflows/crawl.yml, 매일 09·18시 KST)
  └ pnpm crawl → crawler/index.ts → crawler/pipeline.ts
       ① sources 확인
          · 공지 페이지(page): robots.txt 준수, 내용 해시로 변화 감지, 필요하면 브라우저로 열기(render)
          · 뉴스 검색(news): 검색원을 합쳐서 씀 (crawler/news.ts combineNews)
              - Google 뉴스 RSS(제목만, 링크는 robots.txt 차단) · Bing 뉴스 RSS(원문 링크)
              - 언론사 RSS(crawler/feeds.ts PUBLISHER_FEEDS): 경제·산업 섹션 + 보도자료(뉴스와이어). 실행당 한 번 받아 검색어·브랜드 별칭으로 거름.
                피드별 글 수·오류는 last-run.json "feeds" (verified:false 피드는 첫 실행에서 확인, 틀리면 enabled:false)
              - Daum 검색 API(crawler/daum.ts, KAKAO_REST_API_KEY 있을 때): 웹문서·블로그·카페, 원문 주소·작성 시각
              - (네이버 검색 API 구 키가 있으면 함께)
              - 같은 기사(같은 언론사 + 비슷한 제목)는 원문 링크가 있는 쪽을 남김 (Google 링크 대신)
              - 결과 성격(NewsItem.kind): press = 언론 보도, ugc = 블로그·카페 글. Daum 웹문서는 언론사 도메인
                (PRESS_DOMAINS + 이번 실행에서 뉴스 검색원이 보도한 도메인, 브랜드 공식 도메인 제외)이면 press, 아니면 ugc
              - ugc는 언론 합의에 세지 않고 커뮤니티 단서로 넘김: 서로 다른 블로그·카페 2곳 이상 → 승인 대기,
                글 주소·글 속 링크가 공식몰 행사 페이지면 열어서 공식 근거. 보도자료 배포 사이트는 언론사 한 곳으로만 셈
              - 최근 30일 기사, 제목·요약에 검색어가 있는 것만
              - "내달 1~7일", "1일부터 7일까지"는 기사 날짜 기준으로 해석
              - 서로 다른 언론사(도메인) 2곳 이상이 같은 기간 → 자동 등록, 아니면 승인 대기
              - 포털 중계 사이트·커뮤니티 도메인(crawler/community.ts COMMUNITY_DOMAINS)은 언론사로 세지 않음
          · 새 행사 찾기(discover): "<브랜드> 할인 행사" 기사에서 행사 이름을 뽑는다 (crawler/names.ts)
              - 이름 정리: 연도 낱말("26") 제거, 문장 조각("어워즈 공개하고 연말 세일")은 버림
              - 같은 행사 합치기(canonicalName): 블프=블랙프라이데이, 에블프=에이블리 블랙프라이데이, 계절 낱말 순서 무시,
                브랜드명 제거, "X 블랙프라이데이" ≈ "X". 과거 기록·패턴·감시 이름·일정 제목과 맞으면 그 이름으로 부름
              - 2단계: 언론 2곳 이상이 이름을 보도했는데 날짜 합의가 없으면 다른 언론사 기사 본문을 더 열어
                이름 주변에서 기간을 찾음 (이름당 6건, 실행당 40건, 그중 브라우저 12건). 합의 규칙은 뉴스와 같음
          · 커뮤니티(community): 핫딜 게시판 RSS/목록 (뽐뿌·퀘이사존·루리웹·클리앙, 디시는 꺼 둠). 조기 경보용 단서
              - robots.txt 준수, 브라우저로 열지 않음, 봇 확인 페이지·로그인은 우회하지 않음 (진단에 오류로 남김)
              - 글 제목·날짜·주소와 글 속 링크만 봄. 본문·작성자는 저장 안 함. 30일 넘은 글·지난 행사 글은 버림
              - 글 속 링크가 브랜드 공식몰 행사 페이지면 열어서 기간을 읽고 공식 근거(basis page)로 기존 규칙대로 등록·확정
              - 그 밖에는 서로 다른 글 2건 이상일 때만 승인 대기 ("커뮤니티 단서 · 뽐뿌 2건"). 커뮤니티만으로는 확정하지 않음
                (예상 일정 상태로 넣지 않는 이유: 예상은 과거 주기에서 계산한 날짜라는 뜻이고 달력에 바로 공개되기 때문)
              - 사이트별로 켜고 끌 수 있고, 결과·오류("robots.txt 차단", "HTTP 403", "글 0개")는 관리자 '수집 진단' 탭에 보임
       ② crawler/classify.ts: 공식/신뢰 + 정상 기간 → 등록, 예상 일정과 겹치면 확정, 애매하면 candidates
       ③ crawler/patterns.ts: 반복 패턴(patterns) + 작년 확정 일정 → 120일 안의 '예상' 일정 생성
       ④ events/{id}/reports 집계 → 3건 이상 hidden
       ⑤ siteRequests: votes/{uid} 집계(요청자 비공개), 새 요청 시험 수집
          · saleReports(이용자 세일 제보): 승인된 제보의 행사 이름을 knownNames에 넣고, 뉴스가 뒷받침하면 basis report → news
       ⑥ meta/lastRun 기록, 주 1회 crawler/runs/last-run.json 커밋 (60일 비활성 방지)
```

안전장치: 사용자 요청 주소는 DNS로 공인 IP인지 확인하고 리디렉션마다 다시 검사(crawler/net-guard.ts), 본문 3MB 제한, 사용자 요청은 브라우저로 열지 않음.

비밀값 (GitHub Secrets): `FIREBASE_SERVICE_ACCOUNT` (필수), `KAKAO_REST_API_KEY` (선택, Daum 검색), `NAVER_CLIENT_ID`·`NAVER_CLIENT_SECRET` (선택).
웹 설정은 `.env.local` (커밋하지 않음).

## 로드맵

- [x] 월간 달력(여러 날 막대), 목록, 필터, 상세 시트, iCal 피드, 다크/라이트
- [x] Firebase 연결, Google 로그인, 관리자 일정 관리
- [x] 자동 수집(GitHub Actions) + 승인 대기 + 감시 사이트 + 사용자 사이트 요청 + 신고
- [x] 이용자 세일 제보 (`saleReports/{uid}_{KST 날짜}_{1~3}`, 하루 3건은 규칙으로 제한) → 관리자 '제보' 탭에서 승인하면 basis "report" 일정
- [x] 브랜드 구독 + 알림 (캘린더 피드 + 웹 푸시/PWA: `src/lib/push-plan.ts` → `crawler/notify.ts`)
- [ ] 규칙으로 못 잡는 공지는 AI 추출 (선택)
- [ ] 배포 (Vercel 우선, 준비 완료 — 절차는 [DEPLOY.md](DEPLOY.md))
