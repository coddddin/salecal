import { cert, initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import type { Candidate, Pattern, SaleEvent, SiteRequest, Source } from "../src/data/types";
import type { Store } from "./store";

/** 서비스 계정 JSON(환경변수 FIREBASE_SERVICE_ACCOUNT)으로 접속 */
export function firestoreFromEnv(): Firestore {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) throw new Error("FIREBASE_SERVICE_ACCOUNT 환경변수가 없습니다 (GitHub Secrets 확인)");
  const app = initializeApp({ credential: cert(JSON.parse(raw)) });
  return getFirestore(app);
}

const withId = <T>(d: FirebaseFirestore.QueryDocumentSnapshot) => ({ ...(d.data() as T), id: d.id });

export class FirestoreStore implements Store {
  constructor(private db: Firestore) {}

  async sources() {
    const snap = await this.db.collection("sources").where("enabled", "==", true).get();
    return snap.docs.map((d) => withId<Source>(d));
  }
  async updateSource(id: string, patch: Partial<Source>) {
    await this.db.collection("sources").doc(id).set(patch, { merge: true });
  }
  async events() {
    const snap = await this.db.collection("events").get();
    return snap.docs.map((d) => withId<SaleEvent>(d));
  }
  async createEvent(e: Omit<SaleEvent, "id">) {
    return (await this.db.collection("events").add(e)).id;
  }
  async updateEvent(id: string, patch: Partial<SaleEvent>) {
    await this.db.collection("events").doc(id).set(patch, { merge: true });
  }
  async putEvent(id: string, e: Omit<SaleEvent, "id">) {
    await this.db.collection("events").doc(id).set(e);
  }
  async deleteEvent(id: string) {
    await this.db.collection("events").doc(id).delete();
  }
  async reportCounts() {
    // events/{id}/reports/{uid} 를 한 번에 조회
    const snap = await this.db.collectionGroup("reports").get();
    const counts: Record<string, number> = {};
    for (const d of snap.docs) {
      const parent = d.ref.parent.parent;
      if (parent?.parent.id === "events") counts[parent.id] = (counts[parent.id] ?? 0) + 1;
    }
    return counts;
  }
  async approvedReportNames() {
    const snap = await this.db.collection("saleReports").where("status", "==", "approved").get();
    return snap.docs.map((d) => {
      const r = d.data() as { brandId: string; approvedBrandId?: string; title: string };
      return { brandId: r.approvedBrandId ?? r.brandId, title: r.title };
    });
  }
  async addCandidate(c: Candidate) {
    const { id, ...rest } = c;
    try {
      await this.db.collection("candidates").doc(id).create(rest);
      return true;
    } catch {
      return false; // 이미 있음
    }
  }
  async pendingSiteRequests() {
    const snap = await this.db.collection("siteRequests").where("status", "==", "pending").limit(10).get();
    return snap.docs.map((d) => withId<SiteRequest>(d));
  }
  async updateSiteRequest(id: string, patch: Partial<SiteRequest>) {
    await this.db.collection("siteRequests").doc(id).set(patch, { merge: true });
  }
  async voteCounts() {
    const snap = await this.db.collectionGroup("votes").get();
    const counts: Record<string, number> = {};
    for (const d of snap.docs) {
      const parent = d.ref.parent.parent;
      if (parent?.parent.id === "siteRequests") counts[parent.id] = (counts[parent.id] ?? 0) + 1;
    }
    return counts;
  }
  async allSiteRequests() {
    const snap = await this.db.collection("siteRequests").get();
    return snap.docs.map((d) => withId<SiteRequest>(d));
  }
  async patterns() {
    const snap = await this.db.collection("patterns").where("enabled", "==", true).get();
    return snap.docs.map((d) => withId<Pattern>(d));
  }
  async allSources() {
    return (await this.db.collection("sources").get()).docs.map((d) => withId<Source>(d));
  }
  async allPatterns() {
    return (await this.db.collection("patterns").get()).docs.map((d) => withId<Pattern>(d));
  }
  async addSource(s: Omit<Source, "id">) {
    await this.db.collection("sources").add(s);
  }
  async deleteSource(id: string) {
    await this.db.collection("sources").doc(id).delete();
  }
  async addPattern(p: Omit<Pattern, "id">) {
    await this.db.collection("patterns").add(p);
  }
  async appliedDefaults() {
    const d = await this.db.collection("meta").doc("defaults").get();
    return (d.data()?.applied as string[] | undefined) ?? [];
  }
  async setAppliedDefaults(keys: string[]) {
    await this.db.collection("meta").doc("defaults").set({ applied: keys });
  }
}
