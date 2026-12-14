# 배포 가이드 (Vercel 무료 플랜)

세일캘린더를 인터넷에 공개하는 방법입니다. 모든 단계는 **웹 브라우저에서만** 진행하며, Windows에 따로 설치할 프로그램은 없습니다.
처음 한 번만 설정하면, 이후에는 GitHub `main` 브랜치에 코드가 올라갈 때마다 Vercel이 자동으로 다시 배포합니다.

> 준비물
> - GitHub 계정 (저장소 `coddddin/salecal`에 접근 가능해야 함)
> - Firebase 콘솔 접근 권한 (이미 쓰고 있는 프로젝트)
> - 내 PC의 `.env.local` 파일 (Firebase 값 4개가 들어 있음)

---

## 1단계. Vercel 가입과 저장소 가져오기

1. <https://vercel.com/signup> 에 접속해 **Hobby**(무료)를 고르고 **Continue with GitHub**로 가입합니다.
2. 대시보드 오른쪽 위 **Add New… → Project**를 누릅니다.
3. **Import Git Repository** 목록에 `salecal`이 안 보이면 **Adjust GitHub App Permissions**(또는 *Install*)를 눌러
   Vercel이 `coddddin/salecal` 저장소를 읽을 수 있게 허용합니다. (*Only select repositories* → `salecal` 선택이면 충분)
4. 목록의 `salecal` 옆 **Import**를 누릅니다.
5. 설정 화면에서 아래 값은 **자동으로 채워지니 그대로 둡니다.**
   - Framework Preset: `Next.js`
   - Root Directory: `./`
   - Build / Install Command: 기본값 (`pnpm-lock.yaml`을 보고 pnpm을 자동으로 씀)
6. **아직 Deploy를 누르지 말고** 2단계로 갑니다.

## 2단계. 환경 변수 넣기

같은 화면의 **Environment Variables**를 펼치고, `.env.local`에 있는 값 4개를 한 줄씩 추가합니다.

| Key | Value (예시 모양) |
|---|---|
| `NEXT_PUBLIC_FIREBASE_API_KEY` | `AIza…` |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `프로젝트ID.firebaseapp.com` |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID` | `프로젝트ID` |
| `NEXT_PUBLIC_FIREBASE_APP_ID` | `1:1234…:web:abcd…` |

- Windows 메모장에서 `.env.local`을 열고 `=` **뒤의 값만** 복사하세요. 따옴표나 공백은 넣지 않습니다.
- 팁: `.env.local` 내용 전체를 복사해 Key 칸에 **붙여넣기** 하면 4개가 한 번에 들어갑니다.
- 적용 범위(Environments)는 기본값(Production, Preview, Development 모두)이면 됩니다.
- `NEXT_PUBLIC_SITE_URL`은 **지금은 넣지 않아도 됩니다.** 비워 두면 Vercel 운영 주소(`…vercel.app`)를 자동으로 씁니다.
  나중에 내 도메인을 연결하면 그때 `https://내도메인` 으로 넣고 다시 배포하세요.

> 이 값들은 이름에 `NEXT_PUBLIC_`이 붙어 있어 **원래 브라우저에 공개되는 값**입니다(비밀번호가 아님).
> 데이터 보호는 Firestore 보안 규칙(`firestore.rules`)이 맡습니다.
> 단, 서비스 계정 키(`FIREBASE_SERVICE_ACCOUNT`)는 진짜 비밀값입니다. **카카오 로그인을 켤 때만** Vercel에 넣고,
> 그때도 반드시 아래 "(선택) 카카오 로그인 켜기" 절차대로 **Sensitive** 환경 변수로, `NEXT_PUBLIC_` 없이 넣습니다.
> 카카오 로그인을 쓰지 않으면 이 키는 GitHub Secrets(수집기)에만 둡니다.

## 3단계. 배포

1. **Deploy**를 누릅니다. 1~3분 정도 걸립니다.
2. 축하 화면이 나오면 **Continue to Dashboard**를 누르고, **Domains**에 표시된 주소를 확인합니다.
   보통 `salecal.vercel.app`이고, 이미 쓰는 이름이면 `salecal-xxxx.vercel.app`처럼 붙습니다. **이 주소를 메모해 두세요.**
3. 주소를 열어 달력이 보이는지 확인합니다. 아직 Google 로그인은 안 됩니다 (4단계에서 해결).

> 환경 변수를 나중에 바꾸면 자동으로 반영되지 않습니다. **Deployments → 맨 위 배포의 ⋯ → Redeploy**를 눌러야 적용됩니다.
> (`NEXT_PUBLIC_` 값은 빌드할 때 코드에 박히기 때문)

## 4단계. Firebase 로그인 허용 도메인 추가

이걸 안 하면 로그인할 때 "이 주소가 승인된 도메인이 아니에요" 오류가 납니다.

1. <https://console.firebase.google.com> → 세일캘린더 프로젝트를 엽니다.
2. 왼쪽 메뉴 **빌드 → Authentication → 설정** 탭 → **승인된 도메인**으로 갑니다.
3. **도메인 추가**를 누르고 3단계에서 메모한 주소를 넣습니다. **`https://` 없이** `salecal.vercel.app` 처럼만 입력합니다.
4. 사이트를 새로고침하고 오른쪽 위에서 Google 로그인이 되는지 확인합니다.

> Vercel은 PR·브랜치마다 **미리보기 주소**(`salecal-git-브랜치-….vercel.app`)도 만듭니다.
> 미리보기 주소에서는 승인된 도메인이 아니라서 로그인이 안 되는 게 정상입니다. 필요할 때만 그 주소를 따로 추가하세요.

## 5단계. Google Cloud API 키 설정 확인 (중요)

Firebase 웹 API 키는 Google Cloud에 "Browser key"로 만들어져 있습니다. 보안을 강화한다고 **애플리케이션 제한사항**을 걸면 사이트가 고장 납니다.

1. <https://console.cloud.google.com/apis/credentials> → 상단에서 같은 프로젝트를 선택합니다.
2. **API 키** 목록에서 `Browser key (auto created by Firebase)`(또는 값이 `NEXT_PUBLIC_FIREBASE_API_KEY`와 같은 키)를 엽니다.
3. **애플리케이션 제한사항**이 **없음**인지 확인하고, 없음으로 **그대로 둡니다.**

왜 "없음"이어야 하나요?
- 이 사이트는 브라우저뿐 아니라 **Vercel 서버도 같은 키로 Firestore를 읽어서** 달력 화면을 미리 만들어 둡니다.
- 서버 요청에는 브라우저 주소(리퍼러)가 없어서, "HTTP 리퍼러(웹사이트)" 제한을 걸면 서버 읽기가 막힙니다.
  그러면 달력이 실제 일정 대신 **예시 데이터**로 바뀝니다.
- 키가 공개돼도 괜찮은 이유: 누가 무엇을 읽고 쓸 수 있는지는 Firestore 보안 규칙이 정합니다.

(선택) **API 제한사항**은 걸 수 있지만, 로그인에 필요한 API(Identity Toolkit, Token Service 등)를 하나라도 빠뜨리면 로그인이 깨집니다. 잘 모르겠으면 손대지 마세요.

## 6단계. 확인 목록

배포 주소 뒤에 아래 경로를 붙여 열어 봅니다.

- [ ] `/` — 달력이 보이고, 위쪽에 "예시 데이터" 안내가 **없다** (있으면 2단계 값 또는 5단계 키 제한을 확인)
- [ ] Google 로그인 → 로그아웃이 된다 (안 되면 4단계)
- [ ] (카카오 로그인을 켰다면) 카카오 로그인 → 원래 보던 화면으로 돌아오고, 동의 화면에서 취소하면 "취소했어요" 안내가 한 번 뜬다
- [ ] `/admin` — 관리자 계정으로 일정 목록이 보인다
- [ ] `/api/calendar.ics` — 일정 파일이 내려받아진다 (캘린더 앱 구독 주소)
- [ ] `/robots.txt`, `/sitemap.xml` — 주소가 `localhost`가 아니라 내 배포 주소로 나온다
- [ ] 카카오톡·슬랙 등에 주소를 붙여 넣으면 미리보기 이미지가 뜬다
- [ ] `/없는주소` — "페이지를 찾을 수 없어요" 화면이 나온다

## (선택) 더 해 두면 좋은 것

- **서버 지역을 서울로**: Vercel 프로젝트 **Settings → Functions → Function Region**에서 `Seoul (icn1)`을 고르면 Firestore(서울 리전일 때)와 가까워 첫 로딩이 빨라집니다. 바꾼 뒤 Redeploy.
- **내 도메인 연결**: **Settings → Domains**에서 추가 → 안내대로 DNS 설정 → `NEXT_PUBLIC_SITE_URL`에 `https://내도메인` 입력 → Redeploy → Firebase 승인된 도메인에도 내 도메인 추가.
- 자동 수집기(GitHub Actions)는 호스팅과 상관없이 그대로 돌아갑니다. Vercel에서 따로 할 일은 없습니다.

## (선택) 카카오 로그인 켜기

Firebase 무료 플랜에는 카카오 로그인이 없어서, 우리 서버(`/api/auth/kakao/…`)가 카카오 OAuth를 처리한 뒤
Firebase **커스텀 토큰**으로 로그인시킵니다. 카카오 사용자의 Firebase uid는 `kakao:<카카오 회원번호>` 입니다.
아래를 모두 마치기 전에는 사이트에 카카오 버튼이 보이지 않습니다.

### 1. 카카오 앱 만들기
1. <https://developers.kakao.com> 에 카카오 계정으로 로그인 → 오른쪽 위 **내 애플리케이션 → 애플리케이션 추가하기**.
2. 앱 이름(예: `세일캘린더`), 회사명(개인이면 본인 이름), 카테고리를 넣고 저장합니다.
3. 만든 앱 → **앱 설정 → 플랫폼 → Web 플랫폼 등록**에 사이트 도메인을 넣습니다.
   `http://localhost:3000` 과 운영 주소(예: `https://salecal.vercel.app`, 내 도메인이 있으면 그것도)를 한 줄씩.
   (카카오 콘솔 화면 이름은 개편으로 조금 다를 수 있습니다. 메뉴 이름이 다르면 비슷한 항목을 찾으세요.)

### 2. 카카오 로그인 활성화와 Redirect URI
1. **제품 설정 → 카카오 로그인** → **활성화 설정**을 **ON**.
2. 같은 화면 **Redirect URI → Redirect URI 등록**에 아래를 **정확히** 넣습니다 (끝에 `/` 없이).
   - `http://localhost:3000/api/auth/kakao/callback` (내 PC 개발용)
   - `https://salecal.vercel.app/api/auth/kakao/callback` (3단계에서 메모한 운영 주소로 바꿔서)
   - 내 도메인을 연결했다면 `https://내도메인/api/auth/kakao/callback` 도 추가
   > 여기 없는 주소에서 로그인하면 카카오가 `KOE006` 오류를 냅니다. Vercel **미리보기 주소**에서는 등록하지 않는 한 카카오 로그인이 안 되는 게 정상입니다.

### 3. 동의항목
**제품 설정 → 카카오 로그인 → 동의항목**에서
- **닉네임**: *필수 동의* (또는 선택 동의)
- **프로필 사진**: *선택 동의*

이메일 등 다른 항목은 켜지 않습니다 (쓰지 않음). 사진을 거부해도 로그인은 됩니다.

### 4. 키 확인
1. **앱 설정 → 앱 키**에서 **REST API 키**를 복사해 둡니다 → `KAKAO_REST_API_KEY`.
2. (선택, 권장) **제품 설정 → 카카오 로그인 → 보안 → Client Secret**에서 코드를 **생성**하고, 활성화 상태를 **사용함**으로 바꿉니다
   → 그 코드가 `KAKAO_CLIENT_SECRET`. 사용함으로 바꿨다면 이 값을 반드시 함께 넣어야 로그인이 됩니다.

### 5. 서비스 계정 키 준비
수집기(GitHub Secrets)에 이미 넣은 `FIREBASE_SERVICE_ACCOUNT`와 **같은 JSON**을 씁니다.
- 없으면 Firebase 콘솔 → ⚙ 프로젝트 설정 → **서비스 계정** → **새 비공개 키 생성**으로 JSON 파일을 받습니다.
- **반드시 사이트(`NEXT_PUBLIC_FIREBASE_PROJECT_ID`)와 같은 Firebase 프로젝트**의 키여야 합니다. 다르면 "프로젝트 설정이 달라요" 오류가 납니다.
- 이 파일은 **절대 Git에 올리지 말고**, 이름에 `NEXT_PUBLIC_`을 붙이지 마세요 (붙이면 브라우저에 공개됩니다).

### 6. Vercel 환경 변수
Vercel 프로젝트 → **Settings → Environment Variables**에서 추가합니다.

| Key | Value | 비고 |
|---|---|---|
| `KAKAO_REST_API_KEY` | 4단계 REST API 키 | |
| `KAKAO_CLIENT_SECRET` | 4단계 Client Secret 코드 | 선택. **Sensitive** 체크 |
| `FIREBASE_SERVICE_ACCOUNT` | 5단계 JSON 파일 내용 **전체** (`{`부터 `}`까지) | **Sensitive** 체크 |
| `NEXT_PUBLIC_KAKAO_LOGIN` | `1` | 사이트에 카카오 버튼을 보이게 하는 스위치 |

- `FIREBASE_SERVICE_ACCOUNT`는 JSON 파일을 메모장으로 열어 전부 복사해 붙여 넣습니다. 내용을 고치지 마세요.
- 적용 범위는 **Production**(필요하면 Development)만 고르는 것을 권장합니다. 미리보기 배포는 Redirect URI가 없어서 어차피 안 됩니다.
- 저장 후 **Deployments → Redeploy**. (`NEXT_PUBLIC_KAKAO_LOGIN`은 빌드할 때 박히므로 꼭 다시 배포)
- 버튼만 숨기고 싶으면 `NEXT_PUBLIC_KAKAO_LOGIN`을 지우고 Redeploy 하면 됩니다.
  서버 값(`KAKAO_REST_API_KEY` 또는 `FIREBASE_SERVICE_ACCOUNT`)이 없으면 버튼을 눌러도 "지금은 카카오 로그인을 쓸 수 없어요" 안내와 함께 돌아옵니다.

내 PC에서 시험하려면 같은 값을 `.env.local`에 넣고 `pnpm dev` → <http://localhost:3000> 에서 **카카오 로그인**을 눌러 봅니다.
(`FIREBASE_SERVICE_ACCOUNT`는 `.env.local`에 한 줄로 넣고 작은따옴표로 감싸세요: `FIREBASE_SERVICE_ACCOUNT='{"type":"service_account",…}'`)

### 7. 관리자 권한
관리자는 지금처럼 Firestore `admins/{uid}` 문서로만 정해집니다. 카카오로 로그인한 계정을 관리자로 만들려면
Firebase 콘솔 → **Authentication → 사용자**에서 `kakao:`로 시작하는 uid를 복사해 `admins` 컬렉션에 그 uid로 문서를 만드세요.
(같은 사람이라도 Google 계정과 카카오 계정은 서로 다른 사용자로 취급됩니다. 알림 구독도 따로입니다.)

## (선택) 수집기에 Daum 검색 켜기 (권장)

Google 뉴스 링크는 robots.txt가 막아 기사 본문(날짜가 적힌 곳)을 열 수 없습니다. 카카오(Daum) 검색 API는
**원문 주소와 작성 시각**을 주므로, 수집기가 원문 기사 본문을 열어 날짜를 찾을 수 있게 됩니다.
웹문서·블로그·카페 세 가지를 검색하고, 키가 없으면 그냥 건너뜁니다 (다른 검색원은 그대로).

1. 카카오 Developers 앱 → **앱 키 → REST API 키** 복사 (카카오 로그인에 쓰는 것과 **같은 키**. 로그인을 안 켰어도 앱만 있으면 됩니다)
2. GitHub 저장소 → **Settings → Secrets and variables → Actions → New repository secret**
   - 이름 `KAKAO_REST_API_KEY`, 값: 위 REST API 키
3. **Actions → 세일 일정 수집 → Run workflow** 로 한 번 돌리고 `crawler/runs/last-run.json`을 확인합니다.
   - `providers`에 `Daum 웹`·`Daum 블로그`·`Daum 카페`가 보이면 켜진 것
   - 각 감시 대상 결과에 `Daum 웹 50·Daum 블로그 50…` 처럼 건수가 찍힙니다
   - `Daum 웹 HTTP 401: REST API 키가 맞지 않음` → 키 확인. `HTTP 403` → 카카오 앱 설정에서 검색 API를 쓸 수 있는지 확인.
     `HTTP 429` → 하루 호출 한도 초과 (실행당 약 50개 검색어 × 3 = 150회 정도라 보통은 넉넉함)

블로그·카페 글은 **언론 보도로 세지 않습니다** (자동 등록 근거 아님). 서로 다른 블로그·카페 2곳 이상이 같은 기간을 말하면
승인 대기("커뮤니티 단서 · 블로그 2건")에 올리고, 글 속 링크가 브랜드 공식몰 행사 페이지면 그 페이지를 열어 공식 근거로 씁니다.
글 제목·요약·주소·날짜만 쓰고 본문은 저장하지 않습니다.

## (선택) 카카오톡 공유 카드 켜기

일정 상세의 공유 버튼은 키가 없어도 동작합니다 (휴대폰은 기기 공유 시트에서 카카오톡 선택, PC는 링크 복사).
공유 주소는 `/e/<일정ID>` 이고, 카카오톡·슬랙에 붙이면 일정 카드 이미지가 미리보기로 뜹니다.
PC에서도 **카카오톡 버튼으로 바로** 보내려면:

1. 카카오 Developers 앱(카카오 로그인과 같은 앱이어도 됨) → **앱 설정 → 플랫폼 → Web**에 사이트 도메인 등록 (예: `https://salecal.vercel.app`)
2. **앱 키 → JavaScript 키** 복사 → Vercel 환경 변수 `NEXT_PUBLIC_KAKAO_JS_KEY` (공개 값) → Redeploy

## (선택) 푸시 알림 켜기

구독한 브랜드의 세일이 **시작하기 전(당일·1일·3일 전, 사용자가 고름)**과 **마감 전날**에 휴대폰·PC로 알림을 보냅니다.
보내는 쪽은 매일 09·18시에 도는 수집기(GitHub Actions)라서 서버 비용이 들지 않습니다. 같은 알림은 한 번만 갑니다.

지원: 안드로이드·PC의 크롬/엣지/삼성 인터넷/파이어폭스, 맥 사파리, **iPhone·iPad는 iOS 16.4+에서 홈 화면에 추가한 앱으로 열었을 때만**.

### 1. VAPID 키 만들기 (한 번만)
내 PC 저장소 폴더에서:
```bash
pnpm exec web-push generate-vapid-keys
```
`Public Key`와 `Private Key` 두 줄이 나옵니다. **Private Key는 절대 사이트(Vercel)나 코드에 넣지 마세요.**

### 2. Vercel 환경 변수
| Key | Value |
|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | 1단계 Public Key |

저장 후 **Redeploy** (빌드할 때 박히는 값). 이 값이 없으면 "내 알림"에 푸시 영역이 보이지 않습니다.

### 3. GitHub Secrets (저장소 → Settings → Secrets and variables → Actions)
| 이름 | 종류 | 값 |
|---|---|---|
| `NEXT_PUBLIC_VAPID_PUBLIC_KEY` | Secret | 1단계 Public Key |
| `VAPID_PRIVATE_KEY` | Secret | 1단계 Private Key |
| `NEXT_PUBLIC_SITE_URL` | **Variable** (Variables 탭, 선택) | 운영 주소. 없으면 알림 링크는 상대 경로, 연락처는 저장소 주소 |
| `VAPID_SUBJECT` | Secret (선택) | `mailto:내메일` 등. 없으면 위 사이트 주소 사용 |

### 4. Firestore 규칙 배포
푸시 구독은 `users/{uid}/pushSubs`에 저장됩니다. `firestore.rules`는 main에 올라가면 자동으로 배포됩니다 (아래 "Firestore 규칙 자동 배포").
보낸 기록 `pushLog`는 60일이 지나면 `pnpm notify`가 실행될 때마다 지웁니다 (Firestore TTL은 유료 플랜 전용이라 쓰지 않음).

### 5. 확인
1. 사이트 → **내 알림** → 브랜드 하나 구독 → **이 기기로 푸시 알림 → 켜기** → 브라우저 알림 허용.
2. GitHub → Actions → **세일 일정 수집** → Run workflow. 로그의 "푸시 알림 보내기"에 `sent` 수가 찍힙니다.
   오늘 보낼 알림이 없으면 `planned: 0`이 정상입니다. (`pnpm notify --dry-run`으로 보낼 내용만 확인 가능)

## Firestore 규칙 자동 배포

`firestore.rules`가 바뀐 코드가 `main`에 올라가면 GitHub Actions(**Firestore 규칙 배포**)가 Firebase에 규칙을 배포합니다.
콘솔에 규칙을 붙여 넣을 필요가 없습니다. 사이트는 지금처럼 Vercel이 따로 배포합니다.

- 수집기가 쓰는 GitHub Secret `FIREBASE_SERVICE_ACCOUNT`를 그대로 씁니다. 배포할 프로젝트도 그 JSON의 `project_id`로 정해집니다.
- firebase CLI가 아니라 Admin SDK(`pnpm deploy:rules`, `crawler/deploy-rules.ts`)로 배포합니다.
  CLI는 Google Cloud의 Service Usage 권한까지 요구해서 수집기용 서비스 계정으로는 403이 났기 때문입니다.
- 규칙에 문법 오류가 있으면 배포하지 않고 실패합니다. 이때 운영 중인 규칙은 그대로입니다.
- 규칙이 이미 운영 중인 것과 같으면 새로 만들지 않고 넘어갑니다.
- 수동으로 다시 배포하려면 **Actions → Firestore 규칙 배포 → Run workflow**.
- 그래도 `PERMISSION_DENIED`로 실패하면 <https://console.cloud.google.com/iam-admin/iam> 에서 같은 프로젝트를 고르고,
  그 서비스 계정(`firebase-adminsdk-…`)에 **Firebase Rules Admin** 역할을 추가한 뒤 Run workflow로 다시 돌리세요.

## 문제 해결

| 증상 | 원인과 해결 |
|---|---|
| 빌드 실패 | Vercel **Deployments → 실패한 배포 → Build Logs**의 빨간 줄을 확인. 내 PC에서 `pnpm build`가 통과하는지 먼저 확인 |
| 달력에 예시 데이터만 나옴 | 환경 변수 오타/누락, 또는 API 키에 애플리케이션 제한이 걸림 (2·5단계). 고친 뒤 Redeploy |
| 로그인 시 "승인된 도메인이 아니에요" | 4단계 도메인 추가 (`https://` 없이) |
| 로그인 팝업이 바로 닫히거나 반응 없음 | 브라우저 팝업 차단 해제. 사파리에서 계속 안 되면 다른 브라우저로 확인 |
| 카카오 로그인 후 "카카오 로그인에 실패했어요" | Vercel **Logs**에서 `[kakao-login]` 줄 확인. `HTTP 401, invalid_client` → REST API 키·Client Secret 확인, `KOE006`·`redirect_uri` → Redirect URI 등록 확인, `JSON이 아닙니다` → `FIREBASE_SERVICE_ACCOUNT` 값 확인 |
| 카카오 로그인 후 "프로젝트 설정이 달라요" | 서비스 계정 키가 사이트와 다른 Firebase 프로젝트의 것. 카카오 5단계 확인 |
| 관리자에서 저장했는데 달력에 늦게 반영 | 저장하면 캐시를 갱신 표시하고, 다음 방문 때 새로 읽습니다. 한두 번 새로고침하면 반영됩니다 (그 외에는 10분마다 자동 갱신) |

---

## 무료 플랜 주의사항과 대안

- **Vercel Hobby(무료)는 비상업적 개인 용도만 허용**합니다. 광고, 제휴 링크(쿠팡 파트너스 등), 유료 기능처럼 수익이 생기기 시작하면 **Pro(유료)**로 올리거나 다른 호스팅으로 옮겨야 합니다.
- 대안: **Cloudflare Workers + OpenNext**(`@opennextjs/cloudflare`). 무료 한도가 넉넉하고 상업적 이용도 가능하지만,
  설정 파일(`wrangler` 등)을 추가해야 하고 이 앱이 쓰는 Next.js 16 캐시 기능(`use cache`, `cacheComponents`) 지원 여부를 먼저 확인해야 합니다.
  필요해지면 별도 작업으로 진행하세요.
