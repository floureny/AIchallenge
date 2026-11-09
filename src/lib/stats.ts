import { supabase } from "./supabase";
import type { Category, Resource, Source } from "./types";

export type ResourceStats = {
  total: number;
  bySource: Record<Source, number>;
  byCategory: Partial<Record<Category, number>>;
};

export async function getResourceStats(): Promise<ResourceStats> {
  const { data, error } = await supabase.rpc("resource_stats");
  if (error) throw error;
  const stats: ResourceStats = { total: 0, bySource: { eshare: 0, seoul: 0, opendata: 0, private: 0, local: 0 }, byCategory: {} };
  for (const { source, category, n } of (data ?? []) as { source: Source; category: Category; n: number }[]) {
    stats.total += n;
    stats.bySource[source] += n;
    stats.byCategory[category] = (stats.byCategory[category] ?? 0) + n;
  }
  return stats;
}

export async function getPopularSearches(zeroOnly = false) {
  const { data } = await supabase.rpc("popular_searches", { p_days: 30, p_zero_only: zeroOnly, p_limit: 8 });
  return (data ?? []) as { query: string; n: number }[];
}

// 최근 등록된 공공데이터·민간 자원 (공유누리는 일괄 수집이라 제외)
export async function getRecentResources() {
  type Row = Pick<Resource, "id" | "name" | "category" | "source" | "address" | "sido" | "sigungu">;
  const { data, error } = await supabase.rpc("recent_resources", { p_limit: 6 });
  if (!error) return (data ?? []) as Row[];
  // 0019 마이그레이션 전: 예전 쿼리
  const { data: rows } = await supabase
    .from("resources")
    .select("id,name,category,source,address,sido,sigungu,created_at")
    .neq("source", "eshare")
    .order("created_at", { ascending: false })
    .limit(6);
  return (rows ?? []) as Row[];
}
