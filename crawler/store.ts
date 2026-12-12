import type { Candidate, Pattern, SaleEvent, SiteRequest, Source } from "../src/data/types";

/** 수집기가 쓰는 저장소. 실제는 Firestore, 테스트는 메모리. */
export interface Store {
  sources(): Promise<Source[]>;
  updateSource(id: string, patch: Partial<Source>): Promise<void>;
  events(): Promise<SaleEvent[]>;
  createEvent(e: Omit<SaleEvent, "id">): Promise<string>;
  updateEvent(id: string, patch: Partial<SaleEvent>): Promise<void>;
  /** 정해진 id로 일정을 만들거나 통째로 바꾼다 (과거 기록 동기화용) */
  putEvent(id: string, e: Omit<SaleEvent, "id">): Promise<void>;
  deleteEvent(id: string): Promise<void>;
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
  /** 꺼진 것까지 전부 (기본값 동기화용) */
  allSources(): Promise<Source[]>;
  allPatterns(): Promise<Pattern[]>;
  addSource(s: Omit<Source, "id">): Promise<void>;
  deleteSource(id: string): Promise<void>;
  addPattern(p: Omit<Pattern, "id">): Promise<void>;
  /** 이미 적용한 기본값 키 목록 (meta/defaults) */
  appliedDefaults(): Promise<string[]>;
  setAppliedDefaults(keys: string[]): Promise<void>;
  /** 승인된 이용자 세일 제보의 브랜드·행사 이름 (saleReports, status "approved") */
  approvedReportNames?(): Promise<{ brandId: string; title: string }[]>;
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
      applied?: string[];
      reportedNames?: { brandId: string; title: string }[];
    },
  ) {}
  async sources() {
    return this.data.sources.filter((s) => s.enabled);
  }
  async allSources() {
    return this.data.sources;
  }
  async allPatterns() {
    return (this.data.patterns ??= []);
  }
  async addSource(s: Omit<Source, "id">) {
    this.data.sources.push({ ...s, id: `src-${this.data.sources.length + 1}` });
  }
  async deleteSource(id: string) {
    this.data.sources = this.data.sources.filter((s) => s.id !== id);
  }
  async addPattern(p: Omit<Pattern, "id">) {
    (this.data.patterns ??= []).push({ ...p, id: `pat-${this.data.patterns.length + 1}` });
  }
  async appliedDefaults() {
    return this.data.applied ?? [];
  }
  async setAppliedDefaults(keys: string[]) {
    this.data.applied = keys;
  }
  async approvedReportNames() {
    return this.data.reportedNames ?? [];
  }
  async updateSource(id: string, patch: Partial<Source>) {
    Object.assign(this.data.sources.find((s) => s.id === id)!, patch);
  }
  async events() {
    // 복사본 (수집기가 목록에 직접 추가하므로 같은 배열을 주면 두 번 들어간다. 문서 객체는 공유)
    return [...this.data.events];
  }
  async createEvent(e: Omit<SaleEvent, "id">) {
    const id = `auto-${this.data.events.length + 1}`;
    this.data.events.push({ ...e, id });
    return id;
  }
  async updateEvent(id: string, patch: Partial<SaleEvent>) {
    Object.assign(this.data.events.find((e) => e.id === id)!, patch);
  }
  async putEvent(id: string, e: Omit<SaleEvent, "id">) {
    const i = this.data.events.findIndex((x) => x.id === id);
    if (i >= 0) this.data.events[i] = { ...e, id };
    else this.data.events.push({ ...e, id });
  }
  async deleteEvent(id: string) {
    this.data.events = this.data.events.filter((e) => e.id !== id);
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
    return (this.data.patterns ?? []).filter((p) => p.enabled);
  }
}
