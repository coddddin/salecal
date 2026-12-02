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
> 단, 수집기용 서비스 계정 키(`FIREBASE_SERVICE_ACCOUNT`)는 **절대 Vercel에 넣지 마세요.** 그 키는 GitHub Secrets에만 둡니다.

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
- [ ] `/admin` — 관리자 계정으로 일정 목록이 보인다
- [ ] `/api/calendar.ics` — 일정 파일이 내려받아진다 (캘린더 앱 구독 주소)
- [ ] `/robots.txt`, `/sitemap.xml` — 주소가 `localhost`가 아니라 내 배포 주소로 나온다
- [ ] 카카오톡·슬랙 등에 주소를 붙여 넣으면 미리보기 이미지가 뜬다
- [ ] `/없는주소` — "페이지를 찾을 수 없어요" 화면이 나온다

## (선택) 더 해 두면 좋은 것

- **서버 지역을 서울로**: Vercel 프로젝트 **Settings → Functions → Function Region**에서 `Seoul (icn1)`을 고르면 Firestore(서울 리전일 때)와 가까워 첫 로딩이 빨라집니다. 바꾼 뒤 Redeploy.
- **내 도메인 연결**: **Settings → Domains**에서 추가 → 안내대로 DNS 설정 → `NEXT_PUBLIC_SITE_URL`에 `https://내도메인` 입력 → Redeploy → Firebase 승인된 도메인에도 내 도메인 추가.
- 자동 수집기(GitHub Actions)는 호스팅과 상관없이 그대로 돌아갑니다. Vercel에서 따로 할 일은 없습니다.

## 문제 해결

| 증상 | 원인과 해결 |
|---|---|
| 빌드 실패 | Vercel **Deployments → 실패한 배포 → Build Logs**의 빨간 줄을 확인. 내 PC에서 `pnpm build`가 통과하는지 먼저 확인 |
| 달력에 예시 데이터만 나옴 | 환경 변수 오타/누락, 또는 API 키에 애플리케이션 제한이 걸림 (2·5단계). 고친 뒤 Redeploy |
| 로그인 시 "승인된 도메인이 아니에요" | 4단계 도메인 추가 (`https://` 없이) |
| 로그인 팝업이 바로 닫히거나 반응 없음 | 브라우저 팝업 차단 해제. 사파리에서 계속 안 되면 다른 브라우저로 확인 |
| 관리자에서 저장했는데 달력에 늦게 반영 | 저장하면 캐시를 갱신 표시하고, 다음 방문 때 새로 읽습니다. 한두 번 새로고침하면 반영됩니다 (그 외에는 10분마다 자동 갱신) |

---

## 무료 플랜 주의사항과 대안

- **Vercel Hobby(무료)는 비상업적 개인 용도만 허용**합니다. 광고, 제휴 링크(쿠팡 파트너스 등), 유료 기능처럼 수익이 생기기 시작하면 **Pro(유료)**로 올리거나 다른 호스팅으로 옮겨야 합니다.
- 대안: **Cloudflare Workers + OpenNext**(`@opennextjs/cloudflare`). 무료 한도가 넉넉하고 상업적 이용도 가능하지만,
  설정 파일(`wrangler` 등)을 추가해야 하고 이 앱이 쓰는 Next.js 16 캐시 기능(`use cache`, `cacheComponents`) 지원 여부를 먼저 확인해야 합니다.
  필요해지면 별도 작업으로 진행하세요.
