/**
 * Firestore 보안 규칙 배포 (GitHub Actions "Firestore 규칙 배포"에서 실행): pnpm deploy:rules
 *
 * firebase CLI 대신 Admin SDK로 배포한다. CLI는 배포 전에 Firestore API가 켜져 있는지
 * Service Usage API로 확인하는데, 수집기용 서비스 계정에는 그 권한이 없어 403으로 멈췄다.
 * Admin SDK는 규칙만 다루므로 수집기와 같은 FIREBASE_SERVICE_ACCOUNT로 배포할 수 있다.
 * 규칙에 문법 오류가 있으면 새 규칙을 만들지 못하고 실패하며, 운영 중인 규칙은 그대로 남는다.
 */
import { readFileSync } from "node:fs";
import { cert, initializeApp } from "firebase-admin/app";
import { getSecurityRules } from "firebase-admin/security-rules";

async function main() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT 환경변수가 없습니다 (GitHub Secrets 확인)");
  const account = JSON.parse(raw);
  const app = initializeApp({ credential: cert(account) });
  const rules = getSecurityRules(app);

  const source = readFileSync("firestore.rules", "utf8");
  const current = await rules.getFirestoreRuleset().catch(() => null);
  if (current?.source.some((f) => f.content === source)) {
    console.log(`규칙이 이미 최신입니다 (${account.project_id}, ${current.name})`);
    return;
  }
  const released = await rules.releaseFirestoreRulesetFromSource(source);
  console.log(`규칙을 배포했습니다 (${account.project_id}, ${released.name})`);
}

main().catch((e) => {
  console.error("규칙 배포 실패:", e instanceof Error ? e.message : e);
  process.exit(1);
});
