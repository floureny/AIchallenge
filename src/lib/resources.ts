import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "./supabase";
import { goodsSub } from "./taxonomy";
import type { Resource, SearchParams } from "./types";

export const PAGE_SIZE = 200;

// 목록에 필요한 칸만 (원본 데이터 raw는 크고 화면에서 쓰지 않는다)
const LIST_COLUMNS =
  "id,source,external_id,category,name,address,address_detail,sido,sigungu,lat,lng,booking_url,image_url," +
  "provider,fee,open_hours,target,apply_method,contact,description,capacity,data_source,data_date,class_name,is_free," +
  "apply_status,bookable,apply_start_at,apply_end_at,use_start_date,use_end_date,synced_at,updated_at";

// PostgREST or() 문법을 깨는 문자 제거
const clean = (s: string) => s.replace(/[,()%*\\]/g, " ").trim();

// 0019 마이그레이션의 DB 함수(find_resources)가 아직 없으면(PGRST202) 예전 쿼리로 찾는다
const isMissingFunction = (e: { code?: string } | null) => e?.code === "PGRST202";

type FindOptions = { order?: "default" | "bookable"; limit?: number; client?: SupabaseClient };

// 키워드·분류·지역으로 찾기. 띄어 쓴 단어가 모두 이름·주소·상세주소·세부분류 어딘가에 들어 있어야 한다
// DB 함수가 승인 조건을 직접 걸고 검색 전용 좁은 표(resource_search)를 써서 RLS의 느린 전체 스캔을 피한다
export async function findResources(params: Omit<SearchParams, "near">, opts: FindOptions = {}) {
  const client = opts.client ?? supabase;
  const limit = opts.limit ?? PAGE_SIZE;
  const { data, error } = await client.rpc("find_resources", {
    p_keyword: params.keyword?.trim() || null,
    p_category: params.category ?? (params.categoryIn?.length ? params.categoryIn.join(",") : null),
    p_sub: params.sub ?? null,
    p_sido: params.sido ?? null,
    p_sigungu: params.sigungu?.trim() || null,
    p_source: params.source ?? null,
    p_order: opts.order ?? "default",
    p_limit: limit,
  });
  if (!error) {
    const r = data as { total: number; items: Resource[] };
    return { items: r.items, total: r.total };
  }
  if (!isMissingFunction(error)) throw error;
  return legacySearch(client, params, opts.order ?? "default", limit);
}

// 예전 방식 (resources를 직접 조회). DB 함수 적용 전에만 쓰인다
async function legacySearch(client: SupabaseClient, params: Omit<SearchParams, "near">, order: "default" | "bookable", limit: number) {
  // 미리보기처럼 적게 가져올 때는 건수를 세지 않는다 (세는 데 전체 스캔이 한 번 더 든다)
  const counted = limit >= PAGE_SIZE;
  let query = client.from("resources").select(LIST_COLUMNS, counted ? { count: "estimated" } : {});
  if (order === "bookable") query = query.order("bookable", { ascending: false, nullsFirst: false });
  query = query.order("source", { ascending: false }).order("name").limit(limit);

  if (params.category) query = query.eq("category", params.category);
  else if (params.categoryIn?.length) query = query.in("category", params.categoryIn);
  if (params.source) query = query.eq("source", params.source);
  if (params.sido) query = query.eq("sido", params.sido);
  if (params.sigungu) query = query.ilike("sigungu", `%${clean(params.sigungu)}%`);
  // 예전 AI 검색은 세부분류, 나눔터는 상세주소에서 찾았다
  const third = order === "bookable" ? "class_name" : "address_detail";
  for (const word of clean(params.keyword ?? "").split(/s+/).filter(Boolean)) {
    query = query.or(`name.ilike.%${word}%,address.ilike.%${word}%,${third}.ilike.%${word}%`);
  }
  const { data, count, error } = await query;
  if (error) throw error;
  const items = (data ?? []) as unknown as Resource[];
  return { items, total: counted ? (count ?? 0) : items.length };
}

export async function searchResources(params: SearchParams) {
  if (params.near) return searchNearby(params);
  return findResources(params);
}

// 통합검색 미리보기
export type ResourcePreview = Pick<Resource, "id" | "source" | "category" | "name" | "address" | "sido" | "sigungu">;

export async function previewResources(keyword: string, limit: number) {
  if (!keyword.trim()) return { items: [] as ResourcePreview[], total: 0 };
  return findResources({ keyword }, { limit });
}

async function searchNearby({ near, category, categoryIn, sub, source, keyword }: SearchParams) {
  const { data, error } = await supabase.rpc("nearby_resources", {
    p_lat: near!.lat,
    p_lng: near!.lng,
    p_radius_km: near!.radiusKm,
    p_category: category ?? null,
    p_source: source ?? null,
    p_keyword: keyword ? clean(keyword) : null,
    p_limit: PAGE_SIZE,
  });
  if (error) throw error;
  // 내 주변 찾기 함수는 중분류(여러 분류)·물품 소분류 조건이 없어 받아 온 뒤 거른다
  const items = ((data ?? []) as Resource[]).filter(
    (r) => (category || !categoryIn?.length || categoryIn.includes(r.category)) && (!sub || goodsSub(r) === sub),
  );
  return { items, total: items.length };
}

// 반경을 넓혀 가며 결과가 나올 때까지 찾는다
export const NEARBY_RADII = [2, 5, 10, 30];

export async function searchNearbyExpanding(params: SearchParams, lat: number, lng: number) {
  for (const radiusKm of NEARBY_RADII) {
    const result = await searchNearby({ ...params, near: { lat, lng, radiusKm } });
    if (result.total > 0 || radiusKm === NEARBY_RADII[NEARBY_RADII.length - 1]) return { ...result, radiusKm };
  }
  throw new Error("unreachable");
}

// 출처별 건수 (resource_stats 한 번으로. 예전에는 출처마다 전체를 셌다)
export async function countBySource() {
  const { data, error } = await supabase.rpc("resource_stats");
  if (error) throw error;
  const by: Record<string, number> = {};
  for (const { source, n } of (data ?? []) as { source: string; n: number }[]) by[source] = (by[source] ?? 0) + Number(n);
  return { eshare: by.eshare ?? 0, seoul: by.seoul ?? 0, opendata: by.opendata ?? 0, private: by.private ?? 0 };
}

export function logSearch(entry: { query: string; category?: string; sido?: string; result_count: number }) {
  // 수요 분석용. 실패해도 검색에는 영향 없음
  // (쿼리 빌더는 then을 호출해야 실제로 전송된다)
  supabase
    .from("search_logs")
    .insert({ ...entry, query: entry.query.slice(0, 200) })
    .then(() => {});
}
