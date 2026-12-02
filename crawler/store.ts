import type { Candidate, Pattern, SaleEvent, SiteRequest, Source } from "../src/data/types";

/** 수집기가 쓰는 저장소. 실제는 Firestore, 테스트는 메모리. */
export interface Store {
  sources(): Promise<Source[]>;
  updateSource(id: string, patch: Partial<Source>): Promise<void>;
  events(): Promise<SaleEvent[]>;
  createEvent(e: Omit<SaleEvent, "id">): Promise<string>;
  updateEvent(id: string, patch: Partial<SaleEvent>): Promise<void>;
  /** 이벤트별 신고 수 */
  reportCounts(): Promise<Record<string, number>>;
  /** 같은 id가 있으면 덮어쓰지 않음 (중복 후보 방지) */
  addCandidate(c: Candidate): Promise<boolean>;
  pendingSiteRequests(): Promise<SiteRequest[]>;
  updateSiteRequest(id: string, patch: Partial<SiteRequest>): Promise<void>;
  /** 요청별 투표 수 (siteRequests/{host}/votes/{uid} 집계) */
  voteCounts(): Promise<Record<string, number>>;
  allSiteRequests(): Promise<SiteRequest[]>;
  patterns(): Promise<Pattern[]>;
}

export class MemoryStore implements Store {
  constructor(
    public data: {
      sources: Source[];
      events: SaleEvent[];
      candidates: Candidate[];
      siteRequests: SiteRequest[];
      reports: Record<string, number>;
      votes?: Record<string, number>;
      patterns?: Pattern[];
    },
  ) {}
  async sources() {
    return this.data.sources;
  }
  async updateSource(id: string, patch: Partial<Source>) {
    Object.assign(this.data.sources.find((s) => s.id === id)!, patch);
  }
  async events() {
    return this.data.events;
  }
  async createEvent(e: Omit<SaleEvent, "id">) {
    const id = `auto-${this.data.events.length + 1}`;
    this.data.events.push({ ...e, id });
    return id;
  }
  async updateEvent(id: string, patch: Partial<SaleEvent>) {
    Object.assign(this.data.events.find((e) => e.id === id)!, patch);
  }
  async reportCounts() {
    return this.data.reports;
  }
  async addCandidate(c: Candidate) {
    if (this.data.candidates.some((x) => x.id === c.id)) return false;
    this.data.candidates.push(c);
    return true;
  }
  async pendingSiteRequests() {
    return this.data.siteRequests.filter((r) => r.status === "pending");
  }
  async updateSiteRequest(id: string, patch: Partial<SiteRequest>) {
    Object.assign(this.data.siteRequests.find((r) => r.id === id)!, patch);
  }
  async voteCounts() {
    return this.data.votes ?? {};
  }
  async allSiteRequests() {
    return this.data.siteRequests;
  }
  async patterns() {
    return this.data.patterns ?? [];
  }
}
