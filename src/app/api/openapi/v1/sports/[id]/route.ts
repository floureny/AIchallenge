// Open API: 예약 서비스 하나의 상세 (안내문 포함)
// GET /api/openapi/v1/sports/{id}?key=…
import { serverSupabase } from "@/lib/server-guard";
import {
  apiError, apiOk, checkKey, cleanText, isUuid, preflight, RESULT, SERVICE_COLUMNS, toService, type ServiceRow,
} from "@/lib/openapi/server";

export const OPTIONS = preflight;

export async function GET(request: Request, ctx: RouteContext<"/api/openapi/v1/sports/[id]">) {
  const auth = await checkKey(request);
  if ("error" in auth) return auth.error;

  const { id } = await ctx.params;
  if (!isUuid(id)) return apiError(RESULT.BAD_PARAM, "id는 목록 응답의 id(UUID)입니다");

  const { data, error } = await serverSupabase
    .from("resources")
    .select(`${SERVICE_COLUMNS}, description`)
    .eq("id", id)
    .eq("source", "seoul")
    .eq("category", "sports")
    .eq("status", "approved")
    .maybeSingle();
  if (error) return apiError(RESULT.SERVER);
  if (!data) return apiError(RESULT.NOT_FOUND);

  const row = data as unknown as ServiceRow;
  return apiOk({ item: { ...toService(row), description: cleanText(row.description) } }, false, auth.quota);
}
