import { supabase } from "./supabase";
import type { Resource, SearchParams } from "./types";

export const PAGE_SIZE = 200;

// 목록에 필요한 칸만 (원본 데이터 raw는 크고 화면에서 쓰지 않는다)
const LIST_COLUMNS =
  "id,source,external_id,category,name,address,address_detail,sido,sigungu,lat,lng,booking_url,image_url," +
  "provider,fee,open_hours,target,apply_method,contact,description,capacity,data_source,data_date,class_name,is_free," +
  "apply_status,bookable,apply_start_at,apply_end_at,use_start_date,use_end_date,synced_at,updated_at";

// PostgREST or() 문법을 깨는 문자 제거
const clean = (s: string) => s.replace(/[,()%*\\]/g, " ").trim();

export async function searchResources(params: SearchParams) {
  if (params.near) return searchNearby(params);

  let query = supabase
    .from("resources")
    .select(LIST_COLUMNS, { count: "estimated" }) // 결과가 많으면 추정치 (정확히 세면 수 초 걸림)
    .order("source", { ascending: false }) // 민간 자원을 먼저
    .order("name")
    .limit(PAGE_SIZE);

  if (params.category) query = query.eq("category", params.category);
  if (params.source) query = query.eq("source", params.source);
  if (params.sido) query = query.eq("sido", params.sido);
  if (params.sigungu) query = query.ilike("sigungu", `%${clean(params.sigungu)}%`);

  for (const word of clean(params.keyword ?? "").split(/\s+/).filter(Boolean)) {
    query = query.or(`name.ilike.%${word}%,address.ilike.%${word}%,address_detail.ilike.%${word}%`);
  }

  const { data, count, error } = await query;
  if (error) throw error;
  return { items: (data ?? []) as unknown as Resource[], total: count ?? 0 };
}

async function searchNearby({ near, category, source, keyword }: SearchParams) {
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
  const items = (data ?? []) as Resource[];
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

// 출처별 건수: 결과 표시를 막지 않고 뒤에서 정확히 센다
export async function countBySource() {
  const [eshare, seoul, opendata, priv] = await Promise.all(
    (["eshare", "seoul", "opendata", "private"] as const).map((source) =>
      supabase.from("resources").select("id", { count: "exact", head: true }).eq("source", source),
    ),
  );
  return {
    eshare: eshare.count ?? 0,
    seoul: seoul.count ?? 0,
    opendata: opendata.count ?? 0,
    private: priv.count ?? 0,
  };
}

export function logSearch(entry: { query: string; category?: string; sido?: string; result_count: number }) {
  // 수요 분석용. 실패해도 검색에는 영향 없음
  // (쿼리 빌더는 then을 호출해야 실제로 전송된다)
  supabase
    .from("search_logs")
    .insert({ ...entry, query: entry.query.slice(0, 200) })
    .then(() => {});
}
