# 세일캘린더

올리브영·무신사·쿠팡·스팀 등 쇼핑 세일 일정을 한 달력에서 보는 서비스.

```bash
pnpm install
pnpm dev
```

- Firebase 환경변수(`.env.example` 참고)가 없으면 `src/data/events.ts`의 **예시 데이터**로 동작합니다.
- iCal 구독: `/api/calendar.ics`, 브랜드 지정 `?brands=steam,musinsa`, 단일 일정 `?event=<id>`
- 설계와 참고 오픈소스: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)
