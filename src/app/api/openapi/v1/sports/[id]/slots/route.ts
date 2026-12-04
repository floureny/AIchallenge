// Open API: 예약 서비스의 날짜·시간별 예약 현황 (내부 테스트용 가데이터)
// GET /api/openapi/v1/sports/{id}/slots?key=…&from=2026-12-05&to=2026-12-07&status=available
import { serverSupabase } from "@/lib/server-guard";
import {
  addDays, apiError, apiOk, checkKey, isDate, isUuid, preflight, RESULT, slotOut, todayKst,
} from "@/lib/openapi/server";

export const OPTIONS = preflight;

const STATUS = ["available", "booked", "closed"];

export async function GET(request: Request, ctx: RouteContext<"/api/openapi/v1/sports/[id]/slots">) {
  const auth = await checkKey(request);
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(RESULT.BAD_PARAM, "id는 목록 응답의 id(UUID)입니다");

  const q = new URL(request.url).searchParams;
  const from = q.get("from") || todayKst();
  const to = q.get("to") || addDays(from, 6);
  const status = q.get("status");
  if (!isDate(from) || !isDate(to)) return apiError(RESULT.BAD_PARAM, "from·to는 YYYY-MM-DD 형식입니다");
  if (to < from || to > addDays(from, 13)) return apiError(RESULT.BAD_PARAM, "조회 기간은 최대 14일입니다");
  if (status && !STATUS.includes(status)) return apiError(RESULT.BAD_PARAM, "status는 available·booked·closed 중 하나입니다");

  const { data: svc, error: e1 } = await serverSupabase
    .from("resources")
    .select("id, name")
    .eq("id", id)
    .eq("source", "seoul")
    .eq("category", "sports")
    .eq("status", "approved")
    .maybeSingle();
  if (e1) return apiError(RESULT.SERVER);
  if (!svc) return apiError(RESULT.NOT_FOUND);

  let query = serverSupabase
    .from("resource_slots")
    .select("slot_date, start_time, end_time, status")
    .eq("resource_id", id)
    .gte("slot_date", from)
    .lte("slot_date", to);
  if (status) query = query.eq("status", status);
  const { data, error } = await query.order("slot_date").order("start_time").limit(2000);
  if (error) return apiError(RESULT.SERVER);

  const items = (data ?? []).map(slotOut);
  const available = items.filter((s) => s.status === "available").length;
  return apiOk(
    { id: svc.id, name: svc.name, from, to, total_count: items.length, available_count: available, items },
    items.length === 0,
    auth.quota,
  );
}
