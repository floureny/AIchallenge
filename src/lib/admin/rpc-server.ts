// 관리자 DB 함수 호출 (서버 전용). 화면은 /api/admin/rpc를 거쳐서만 부른다.
// ADMIN_DATA_MODE=db 이면 Supabase의 admin_* 함수를, 아니면 예시 데이터(mock)를 쓴다.
// (관리자 DB 마이그레이션 0011·0012를 적용하기 전까지는 예시 데이터로 화면을 검수한다)
import { adminSupabase } from "../server-guard";
import { mockRpc } from "./mock";

export const ADMIN_FUNCTIONS = [
  "admin_list_applications",
  "admin_get_application",
  "admin_set_application_status",
  "admin_publish_submission",
  "admin_list_resources",
  "admin_export_resources",
  "admin_get_resource",
  "admin_update_resource",
  "admin_verify_resources",
  "admin_set_resources_status",
  "admin_guess_coords",
  "admin_import_resources",
  "admin_dashboard",
  "admin_search_report",
  "admin_quality_report",
  "admin_link_report",
  "admin_refresh_duplicates",
  "admin_list_duplicates",
  "admin_resolve_duplicate",
  "admin_sync_status",
  "link_check_queue",
  "link_check_save",
  // 육아용품 모음터 (예시 데이터 모드 없이 항상 실제 DB)
  "admin_baby_overview",
  "admin_baby_donations",
  "admin_baby_donation",
  "admin_baby_decide",
  "admin_baby_board",
  "admin_baby_set_asset",
  "admin_baby_rentals",
  "admin_baby_rental_action",
  "admin_baby_report",
  "admin_baby_export",
  // 개인 물품 (0018)
  "admin_baby_goods_list",
  "admin_baby_goods_set_status",
  "admin_baby_goods_set_uses",
  "admin_baby_goods_set_listed",
  "admin_baby_goods_get",
  // 모음터 통합 접수함 (0020)
  "admin_gather_inbox",
  "admin_gather_summary",
  // Open API 인증키 (0033)
  "admin_openapi_keys",
  "admin_openapi_set_key",
] as const;
export type AdminFunction = (typeof ADMIN_FUNCTIONS)[number];

export const isMockMode = () => process.env.ADMIN_DATA_MODE !== "db";

// 모음터(육아용품·개인 물품·기관 신청)는 예시 데이터 모드에서도 항상 실제 DB를 쓴다.
// 통합 접수함이 실제 DB를 읽으므로, 기관 신청 상세·처리도 같은 데이터를 봐야 한다.
const LIVE_FUNCTIONS = new Set<string>(["admin_get_application", "admin_set_application_status", "admin_publish_submission", "admin_list_applications"]);
const isLiveFunction = (fn: string) => fn.startsWith("admin_baby_") || fn.startsWith("admin_gather_") || fn.startsWith("admin_openapi_") || LIVE_FUNCTIONS.has(fn);

export class AdminRpcError extends Error {}

export async function adminRpc<T = unknown>(fn: AdminFunction, args: Record<string, unknown> = {}): Promise<T> {
  if (isMockMode() && !isLiveFunction(fn)) return mockRpc(fn, args) as T;
  const { data, error } = await adminSupabase.rpc(fn, { p_token: process.env.ADMIN_TOKEN, ...args });
  if (error) {
    // 입력값 검증 메시지(한글)는 그대로, 나머지는 일반 오류로
    throw new AdminRpcError(/[가-힣]/.test(error.message) ? error.message : `처리 중 오류가 발생했어요. (${error.code ?? "DB"})`);
  }
  return data as T;
}
