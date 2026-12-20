/**
 * 웹 푸시 알림 보내기 (GitHub Actions에서 수집 뒤에 실행): pnpm notify [--dry-run]
 *
 * 1. users/{uid}/pushSubs/{id} 를 모두 읽어(collectionGroup) 푸시를 켠 사용자만 고른다
 * 2. 그 사용자의 구독 브랜드·알림 시점(users/{uid})과 일정으로 오늘 보낼 알림을 계산 (src/lib/push-plan.ts)
 * 3. pushLog/{uid}__{key} 에 이미 보낸 기록이 있으면 건너뛰고, 보낸 뒤 기록한다
 * 4. 만료된 구독(404·410)은 지운다
 * 5. eventStatus/{id}에 지난 실행의 예상/확정 상태를 남겨, 예상→확정 전환을 한 번 알린다
 *
 * 필요한 값: FIREBASE_SERVICE_ACCOUNT, NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY,
 *           VAPID_SUBJECT·NEXT_PUBLIC_SITE_URL (선택)
 * VAPID 키가 없으면 아무것도 하지 않고 끝난다 (푸시를 아직 안 켠 배포).
 */
import { createHash } from "node:crypto";
import { pathToFileURL } from "node:url";
import { FieldValue, type Firestore } from "firebase-admin/firestore";
import { sendNotification, WebPushError, type PushSubscription } from "web-push";
import { BRANDS } from "../src/data/brands";
import type { SaleEvent } from "../src/data/types";
import { addDays, todayKST } from "../src/lib/dates";
import { toAlarmDays } from "../src/lib/ics";
import { finalizeForUser, planForUser } from "../src/lib/push-plan";
import { firestoreFromEnv } from "./firestore-store";

const REPO_URL = "https://github.com/coddddin/salecal";
const env = (k: string) => process.env[k]?.trim().replace(/^["']|["']$/g, "") || undefined;

/** pushLog 문서 ID: uid와 key를 합쳐 해시 (key에 / 같은 문자가 있어도 안전) */
export const logId = (uid: string, key: string) => createHash("sha256").update(`${uid}\n${key}`).digest("hex").slice(0, 40);

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const publicKey = env("NEXT_PUBLIC_VAPID_PUBLIC_KEY");
  const privateKey = env("VAPID_PRIVATE_KEY");
  // 연락처(subject): 지정값 → 사이트 주소 → 저장소 주소 (localhost는 사파리가 거부)
  const subject = env("VAPID_SUBJECT") ?? env("NEXT_PUBLIC_SITE_URL") ?? REPO_URL;
  if (!publicKey || !privateKey) {
    console.log("[notify] VAPID 키(NEXT_PUBLIC_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY)가 없어 건너뜀");
    return;
  }
  // 사이트 주소가 없으면 상대 경로로 보낸다 (서비스 워커가 자기 사이트 기준으로 연다)
  const site = (env("NEXT_PUBLIC_SITE_URL") ?? "").replace(/\/$/, "");
  const db = firestoreFromEnv();
  const today = todayKST();
  const summary = await runNotify(db, { today, site, dryRun, vapid: { subject, publicKey, privateKey } });
  if (!dryRun) Object.assign(summary, { pruned: await pruneLog(db) });
  console.log(JSON.stringify({ today, dryRun, ...summary }, null, 2));
}

interface Vapid {
  subject: string;
  publicKey: string;
  privateKey: string;
}

export async function runNotify(db: Firestore, opts: { today: string; site: string; dryRun: boolean; vapid: Vapid }) {
  const subSnap = await db.collectionGroup("pushSubs").get();
  const subsByUid = new Map<string, { ref: FirebaseFirestore.DocumentReference; sub: PushSubscription }[]>();
  for (const d of subSnap.docs) {
    const uid = d.ref.parent.parent?.id;
    const x = d.data();
    if (!uid || d.ref.parent.parent?.parent.id !== "users") continue;
    if (typeof x.endpoint !== "string" || typeof x.p256dh !== "string" || typeof x.auth !== "string") continue;
    const list = subsByUid.get(uid) ?? [];
    list.push({ ref: d.ref, sub: { endpoint: x.endpoint, keys: { p256dh: x.p256dh, auth: x.auth } } });
    subsByUid.set(uid, list);
  }
  const summary = { users: subsByUid.size, devices: subSnap.size, planned: 0, sent: 0, failed: 0, removed: 0, confirmedTransitions: 0 };

  // 앞으로 알림이 될 수 있는 일정만 (종료가 오늘 이후)
  const evSnap = await db.collection("events").where("end", ">=", opts.today).get();
  const events = evSnap.docs.map((d) => ({ ...(d.data() as SaleEvent), id: d.id }));
  const brandSnap = await db.collection("brands").get();
  const names: Record<string, string> = Object.fromEntries(BRANDS.map((b) => [b.id, b.name]));
  for (const d of brandSnap.docs) if (typeof d.data().name === "string") names[d.id] = d.data().name;

  // 예상→확정 전환 감지: 지난 실행 상태(eventStatus)와 비교한다.
  // 처음 보는 일정은 전환이 아니므로 기록만 남긴다 (새로 등록된 확정 일정까지 알리면 시끄럽다).
  const statusRefs = events.map((e) => db.collection("eventStatus").doc(e.id));
  const statusDocs = statusRefs.length ? await db.getAll(...statusRefs) : [];
  const confirmedIds = new Set<string>();
  events.forEach((e, i) => {
    if (statusDocs[i]?.data()?.status === "expected" && e.status === "confirmed") confirmedIds.add(e.id);
  });
  summary.confirmedTransitions = confirmedIds.size;
  if (!opts.dryRun && events.length) {
    for (let i = 0; i < events.length; i += 400) {
      const batch = db.batch();
      for (const e of events.slice(i, i + 400)) {
        batch.set(db.collection("eventStatus").doc(e.id), {
          status: e.status,
          expireAt: new Date(`${addDays(e.end, 60)}T00:00:00Z`),
        });
      }
      await batch.commit();
    }
  }

  // getAll()은 인자가 0개면 던지므로, 푸시 구독자가 없으면 여기서 끝낸다 (위의 eventStatus 기록은 이미 끝남)
  if (!subsByUid.size) return summary;
  const userRefs = [...subsByUid.keys()].map((uid) => db.collection("users").doc(uid));
  const userDocs = await db.getAll(...userRefs);

  for (const u of userDocs) {
    const raw = u.data() ?? {};
    const brands = Array.isArray(raw.brands) ? raw.brands.filter((b: unknown): b is string => typeof b === "string") : [];
    if (!brands.length) continue;
    const planned = planForUser({ uid: u.id, brands, alarmDays: toAlarmDays(raw.alarmDays) }, events, opts.today, names, confirmedIds);
    if (!planned.length) continue;

    const logRefs = planned.map((p) => db.collection("pushLog").doc(logId(u.id, p.key)));
    const logs = await db.getAll(...logRefs);
    const sent = new Set(planned.filter((_, i) => logs[i].exists).map((p) => p.key));
    const batches = finalizeForUser(planned, sent);
    summary.planned += batches.length;

    for (const { push, keys } of batches) {
      const payload = JSON.stringify({ title: push.title, body: push.body, url: `${opts.site}${push.url}`, tag: push.tag });
      if (opts.dryRun) {
        console.log("[notify] (dry-run)", u.id.slice(0, 6), push.title);
        continue;
      }
      let ok = false;
      for (const { ref, sub } of subsByUid.get(u.id) ?? []) {
        try {
          await sendNotification(sub, payload, { vapidDetails: opts.vapid, TTL: 60 * 60 * 12, urgency: "normal", topic: topicOf(push.tag) });
          ok = true;
          summary.sent++;
        } catch (err) {
          if (err instanceof WebPushError && (err.statusCode === 404 || err.statusCode === 410)) {
            await ref.delete(); // 브라우저에서 알림을 끄거나 앱을 지운 기기
            summary.removed++;
          } else {
            summary.failed++;
            console.warn("[notify] 전송 실패:", err instanceof WebPushError ? `HTTP ${err.statusCode} ${err.body}` : err);
          }
        }
      }
      if (ok) {
        // 한 기기라도 받았으면 보낸 것으로 기록 (expireAt 지나면 pruneLog가 지움)
        const batch = db.batch();
        for (const key of keys) {
          batch.set(db.collection("pushLog").doc(logId(u.id, key)), {
            sentAt: FieldValue.serverTimestamp(),
            expireAt: new Date(`${addDays(opts.today, 60)}T00:00:00Z`),
          });
        }
        await batch.commit();
      }
    }
  }
  return summary;
}

/** 60일 지난 발송 기록 지우기 (무료 플랜은 Firestore TTL을 못 써서 직접 정리). 한 번에 최대 400건 */
async function pruneLog(db: Firestore): Promise<number> {
  const oldStatus = await db.collection("eventStatus").where("expireAt", "<", new Date()).limit(400).get();
  if (!oldStatus.empty) {
    const batch = db.batch();
    oldStatus.docs.forEach((d) => batch.delete(d.ref));
    await batch.commit();
  }
  const old = await db.collection("pushLog").where("expireAt", "<", new Date()).limit(400).get();
  if (old.empty) return 0;
  const batch = db.batch();
  old.docs.forEach((d) => batch.delete(d.ref));
  await batch.commit();
  return old.size;
}

/** Topic 헤더: 같은 topic의 대기 중 알림은 새 것으로 바뀐다 (URL-safe base64 32자 이하) */
function topicOf(tag: string): string {
  return createHash("sha256").update(tag).digest("base64url").slice(0, 32);
}

// pnpm notify로 직접 실행할 때만 돈다 (테스트에서 import할 때는 돌지 않음)
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(e);
    process.exit(1);
  });
}
