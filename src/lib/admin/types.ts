// 관리자 DB 함수(supabase/migrations/0012_admin_functions.sql)가 돌려주는 모양.
// 예시 데이터(mock)도 같은 모양을 돌려주므로 화면은 어느 쪽인지 몰라도 된다.
import type { Category, Source } from "../types";

export type AdminSource = Source | "local";
export type ApplicationKind = "private" | "agency";
export type ApplicationStatus = "submitted" | "reviewing" | "approved" | "rejected" | "published";
export type LinkState = "ok" | "suspect" | "dead" | "unchecked" | "none";
export type ResourceStatus = "approved" | "hidden" | "pending" | "rejected";

export type ActionLog = { admin: string; action: string; note: string | null; at: string };

export type ApplicationRow = {
  kind: ApplicationKind;
  id: string;
  seq: number;
  receipt_no: string;
  title: string;
  org: string;
  region: string | null;
  status: ApplicationStatus;
  created_at: string;
  updated_at: string;
  idle_days: number;
  stale: boolean;
  total: number;
};

export type SubmissionFull = {
  kind: "private";
  id: string;
  seq: number;
  receipt_no: string;
  status: ApplicationStatus;
  category: Category;
  name: string;
  address: string;
  address_detail: string | null;
  capacity: number | null;
  open_hours: string | null;
  fee: string | null;
  target: string | null;
  apply_method: string | null;
  provider: string;
  provider_type: string | null;
  contact: string;
  description: string | null;
  photos: string[];
  review_note: string | null;
  resource_id: string | null;
  created_at: string;
  updated_at: string;
  reviewed_at: string | null;
  actions: ActionLog[];
  resources: { id: string; name: string; status: ResourceStatus; source: AdminSource }[];
};

export type ResourceRow = {
  id: string;
  source: AdminSource;
  category: Category;
  name: string;
  sido: string | null;
  sigungu: string | null;
  address: string | null;
  provider: string | null;
  booking_url: string | null;
  status: ResourceStatus;
  last_refreshed: string;
  stale: boolean;
  quality: number;
  link_state: LinkState;
  total: number;
};

export type ResourceFull = {
  id: string;
  source: AdminSource;
  external_id: string | null;
  category: Category;
  class_name: string | null;
  name: string;
  address: string | null;
  address_detail: string | null;
  sido: string | null;
  sigungu: string | null;
  lat: number | null;
  lng: number | null;
  booking_url: string | null;
  image_url: string | null;
  provider: string | null;
  fee: string | null;
  is_free: boolean | null;
  open_hours: string | null;
  target: string | null;
  apply_method: string | null;
  contact: string | null;
  description: string | null;
  capacity: number | null;
  status: ResourceStatus;
  hidden_reason: string | null;
  merged_into: string | null;
  merged_into_name: string | null;
  data_source: string | null;
  synced_at: string | null;
  verified_at: string | null;
  created_at: string;
  updated_at: string;
  quality: number;
  missing: string[];
  last_refreshed: string;
  link: { url: string; ok: boolean; status_code: number | null; error: string | null; fail_count: number; checked_at: string; state: LinkState } | null;
  views_30d: { open: number; booking: number };
  actions: ActionLog[];
};

export type ResourceFilter = {
  q?: string;
  source?: AdminSource;
  sido?: string;
  sigungu?: string;
  category?: Category;
  status?: ResourceStatus;
  flag?: "stale" | "dead" | "suspect" | "lowq" | "nolink";
  sort?: "name" | "oldest" | "quality" | "recent";
};

// 엑셀 가져오기 한 행 (DB 칸 이름 그대로)
export type ImportRow = {
  _row: number;
  external_id?: string;
  category: Category;
  class_name?: string;
  name: string;
  address?: string;
  address_detail?: string;
  sido?: string;
  sigungu?: string;
  lat?: number;
  lng?: number;
  booking_url?: string;
  image_url?: string;
  provider?: string;
  fee?: string;
  is_free?: boolean;
  open_hours?: string;
  target?: string;
  apply_method?: string;
  contact?: string;
  description?: string;
  capacity?: number;
};

export type DashboardData = {
  applications: { kind: ApplicationKind; status: ApplicationStatus; n: number }[];
  stale_applications: ApplicationRow[];
  top_keywords: { query: string; n: number; zero: number }[];
  zero_keywords: { query: string; n: number }[];
  searches: { today: number; week: number; ai_week: number };
  resources: { total: number; hidden: number; pending: number; stale: number; quality_avg: number };
  links: { dead: number; suspect: number; checked: number; last_checked_at: string | null };
  duplicates_pending: number;
  sync: { code: string; name: string; last_synced_at: string | null; last_status: "success" | "failed" | null }[];
};

export type SearchReport = {
  days: number;
  totals: { searches: number; ai: number; zero: number; opens: number; bookings: number };
  top_queries: { query: string; n: number; avg_results: number; zero_pct: number }[];
  zero_queries: { query: string; ai: boolean; n: number; last_at: string; sido: string | null }[];
  ai_questions: { query: string; result_count: number; at: string }[];
  search_by_region_category: { sido: string; category: Category | "all"; n: number }[];
  views_by_region_category: { sido: string; category: Category; opens: number; bookings: number }[];
  top_resources: { id: string; name: string; source: AdminSource; category: Category; sido: string | null; sigungu: string | null; opens: number; bookings: number }[];
  daily: { day: string; searches: number; zero: number; views: number }[];
};

export type QualityReport = {
  national: { n: number; avg: number };
  scope: { n: number; avg: number };
  regions: { region: string; n: number; avg: number; low_pct: number }[];
  by_source: { source: AdminSource; n: number; avg: number }[];
  fields: { field: string; filled_pct: number }[];
  histogram: { score: number; n: number }[];
};

export type LinkReport = {
  summary: { urls: number; checked: number; ok: number; suspect: number; dead: number; checked_24h: number; last_checked_at: string | null };
  by_host: { host: string; dead: number; suspect: number; checked: number }[];
  broken: {
    url: string;
    status_code: number | null;
    error: string | null;
    fail_count: number;
    checked_at: string;
    last_ok_at: string | null;
    resources: number;
    example: { id: string; name: string; source: AdminSource } | null;
  }[];
};

export type DupSide = {
  id: string;
  source: AdminSource;
  name: string;
  category: Category;
  address: string | null;
  address_detail: string | null;
  provider: string | null;
  contact: string | null;
  booking_url: string | null;
  lat: number | null;
  lng: number | null;
  status: ResourceStatus;
  quality: number;
  sido: string | null;
  sigungu: string | null;
};

export type DuplicatePair = {
  id: number;
  reason: "same_booking" | "same_address" | "near_similar";
  name_sim: number;
  distance_m: number | null;
  status: "pending" | "merged" | "hidden" | "dismissed";
  resolved_by: string | null;
  resolved_at: string | null;
  a: DupSide;
  b: DupSide;
};

export type SyncRun = {
  id: number;
  source: string;
  started_at: string;
  finished_at: string;
  upserted: number | null;
  removed: number | null;
  status: "success" | "failed";
  error: string | null;
  note: string | null;
};

export type SyncStatus = {
  sources: {
    code: string;
    name: string;
    provider: string | null;
    homepage: string | null;
    last_synced_at: string | null;
    approved: number;
    hidden: number;
    newest_synced_at: string | null;
    last_run: SyncRun | null;
    failures_7d: number;
  }[];
  runs: SyncRun[];
};
