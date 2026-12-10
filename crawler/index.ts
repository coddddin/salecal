import { mkdirSync, writeFileSync } from "node:fs";
import { HISTORY } from "../src/data/history";
import { todayKST } from "../src/lib/dates";
import { syncDefaults } from "./defaults";
import { syncHistory } from "./history-sync";
import { httpFetcher } from "./fetch";
import { FirestoreStore, firestoreFromEnv } from "./firestore-store";
import { daumSources } from "./daum";
import { publisherFeeds } from "./feeds";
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

  // Google(제목) + Bing(원문 링크·요약, 키 불필요) + 언론사 RSS(원문 링크, 실행당 한 번 받아 검색어로 거름).
  // 카카오 REST API 키가 있으면 Daum 웹·블로그·카페 검색, 네이버 구 API 키가 있으면 네이버 뉴스도 함께 사용
  const feeds = publisherFeeds(httpFetcher);
  const newsSources: NewsSearch[] = [googleNews, bingNews, feeds];
  const { NAVER_CLIENT_ID, NAVER_CLIENT_SECRET, KAKAO_REST_API_KEY } = process.env;
  if (NAVER_CLIENT_ID && NAVER_CLIENT_SECRET) newsSources.push(naverNews(NAVER_CLIENT_ID, NAVER_CLIENT_SECRET));
  const daum = daumSources(KAKAO_REST_API_KEY);
  newsSources.push(...daum);
  console.log(daum.length ? "Daum 검색 API 사용 (웹·블로그·카페)" : "KAKAO_REST_API_KEY 없음: Daum 검색은 건너뜀");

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
  // 관리자 화면 표시용. 기사 문장 샘플(discoverSamples)은 실행 기록 파일에만 남기고 Firestore에는 넣지 않는다
  const { discoverSamples, ...forDb } = summary;
  await db.collection("meta").doc("lastRun").set(forDb);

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
  // 언론사 RSS 피드별 글 수·오류 (주소가 맞는지 첫 실행에서 확인용), 쓴 검색원
  const providers = newsSources.map((s) => s.name ?? "?");
  const report = { ...forDb, defaults, history, providers, feeds: feeds.status(), sources };
  console.log(JSON.stringify(report, null, 2));
  mkdirSync("crawler/runs", { recursive: true });
  // 새 행사 찾기 진단 샘플(브랜드당 최대 2개, 80자)은 이 파일에만
  writeFileSync("crawler/runs/last-run.json", JSON.stringify(discoverSamples ? { ...report, discoverSamples } : report, null, 2) + "\n");
}

main()
  // 시간 초과로 버린 작업(멈춘 브라우저 등)이 남아 있어도 프로세스가 끝나도록
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
