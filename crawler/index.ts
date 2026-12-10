import { mkdirSync, writeFileSync } from "node:fs";
import { HISTORY } from "../src/data/history";
import { todayKST } from "../src/lib/dates";
import { syncDefaults } from "./defaults";
import { syncHistory } from "./history-sync";
import { httpFetcher } from "./fetch";
import { FirestoreStore, firestoreFromEnv } from "./firestore-store";
import { bingNews, combineNews, googleNews, naverNews, type NewsSearch } from "./news";
import { runCrawl } from "./pipeline";

/** GitHub Actions에서 실행: pnpm crawl [--force] */
async function main() {
  const db = firestoreFromEnv();
  const store = new FirestoreStore(db);

  // 코드의 기본 감시 목록·반복 패턴을 Firestore에 반영 (관리자가 지운 항목은 그대로 둠)
  const defaults = await syncDefaults(store);
  const today = todayKST();
  // 최근 5년 과거 기록 중 끝난 회차를 지난 일정으로 반영 (고정 id, 관리자가 고친·지운 건 그대로)
  const history = await syncHistory(store, today, { history: HISTORY });

  // Google(제목) + Bing(원문 링크·요약, 키 불필요). 네이버 구 API 키가 있으면 함께 사용
  const newsSources: NewsSearch[] = [googleNews, bingNews];
  const { NAVER_CLIENT_ID, NAVER_CLIENT_SECRET } = process.env;
  if (NAVER_CLIENT_ID && NAVER_CLIENT_SECRET) newsSources.push(naverNews(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET));

  const summary = await runCrawl(
    store,
    { fetcher: httpFetcher, news: combineNews(newsSources) },
    {
      today,
      now: new Date().toISOString(),
      force: process.argv.includes("--force"),
      history: HISTORY,
      log: (line) => console.log(`[수집] ${line}`),
    },
  );
  await db.collection("meta").doc("lastRun").set(summary); // 관리자 화면 표시용

  // 공개 저장소에 남기는 실행 기록: 감시 대상별 결과 요약 (개인정보 없음)
  const status = new Map(summary.sources.map((s) => [s.id, s.status]));
  const sources = (await store.allSources())
    .map((s) => ({
      brand: s.kind === "community" ? `community:${s.site ?? ""}` : s.brandId,
      kind: s.follow ? "newsroom" : (s.kind ?? "page"),
      target: s.query ?? s.url,
      enabled: s.enabled,
      status: status.get(s.id) ?? "-",
      result: s.lastError || s.lastResult || "",
    }))
    .sort((a, b) => a.brand.localeCompare(b.brand) || a.kind.localeCompare(b.kind));
  const report = { ...summary, defaults, history, sources };
  console.log(JSON.stringify(report, null, 2));
  mkdirSync("crawler/runs", { recursive: true });
  writeFileSync("crawler/runs/last-run.json", JSON.stringify(report, null, 2) + "\n");
}

main()
  // 시간 초과로 버린 작업(멈춘 브라우저 등)이 남아 있어도 프로세스가 끝나도록
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
