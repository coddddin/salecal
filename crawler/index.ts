import { mkdirSync, writeFileSync } from "node:fs";
import { todayKST } from "../src/lib/dates";
import { httpFetcher } from "./fetch";
import { FirestoreStore, firestoreFromEnv } from "./firestore-store";
import { bingNews, combineNews, googleNews, naverNews, type NewsSearch } from "./news";
import { runCrawl } from "./pipeline";

/** GitHub Actions에서 실행: pnpm crawl [--force] */
async function main() {
  const db = firestoreFromEnv();
  const store = new FirestoreStore(db);

  // Google(제목) + Bing(원문 링크·요약, 키 불필요). 네이버 구 API 키가 있으면 함께 사용
  const newsSources: NewsSearch[] = [googleNews, bingNews];
  const { NAVER_CLIENT_ID, NAVER_CLIENT_SECRET } = process.env;
  if (NAVER_CLIENT_ID && NAVER_CLIENT_SECRET) newsSources.push(naverNews(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET));

  const summary = await runCrawl(
    store,
    { fetcher: httpFetcher, news: combineNews(newsSources) },
    { today: todayKST(), now: new Date().toISOString(), force: process.argv.includes("--force") },
  );
  console.log(JSON.stringify(summary, null, 2));
  await db.collection("meta").doc("lastRun").set(summary); // 관리자 화면 표시용
  // 실행 기록을 저장소에 남겨 GitHub의 "60일 비활성 시 예약 중지"를 막는다 (커밋은 워크플로가 주 1회만)
  mkdirSync("crawler/runs", { recursive: true });
  writeFileSync("crawler/runs/last-run.json", JSON.stringify(summary, null, 2) + "\n");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
