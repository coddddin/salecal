# 세일캘린더

올리브영·무신사·쿠팡·스팀 등 쇼핑 세일 일정을 한 달력에서 보는 서비스.

```bash
pnpm install
pnpm dev
```

- `.env.example`을 `.env.local`로 복사해 Firebase 웹 설정을 넣으세요. 없으면 `src/data/events.ts`의 **예시 데이터**로 동작합니다.
- 키·비밀값은 절대 커밋하지 않습니다 (`.env*`는 무시됨, 수집기 키는 GitHub Secrets).
- iCal 구독: `/api/calendar.ics`, 브랜드 지정 `?brands=steam,musinsa`, 단일 일정 `?event=<id>`
- 설계와 참고 오픈소스: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
- 배포(Vercel 무료 플랜, 단계별): [docs/DEPLOY.md](docs/DEPLOY.md)
