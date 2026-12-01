// Open API: 서울시 체육시설 예약 서비스 목록
// GET /api/openapi/v1/sports?key=…&sigungu=마포구&type=테니스장&keyword=올림픽&bookable=true&page=1&size=20
import { serverSupabase } from "@/lib/server-guard";
import {
  apiError, apiOk, checkKey, preflight, RESULT, isSigungu, SERVICE_COLUMNS, SPORT_TYPES, toService, type ServiceRow,
} from "@/lib/openapi/server";

export const OPTIONS = preflight;

export async function GET(request: Request) {
  const auth = await checkKey(request);
  if ("error" in auth) return auth.error;

  const q = new URL(request.url).searchParams;
  const sigungu = q.get("sigungu")?.trim() || null;
  const type = q.get("type")?.trim() || null;
  const keyword = (q.get("keyword") ?? "").replace(/[,()*%\\]/g, " ").trim().slice(0, 40);
  const bookable = q.get("bookable");
  const page = Number(q.get("page") ?? 1);
  const size = Number(q.get("size") ?? 20);

  if (sigungu && !isSigungu(sigungu)) return apiError(RESULT.BAD_PARAM, "sigungu는 자치구 이름입니다. 예) 마포구");
  if (type && !(SPORT_TYPES as readonly string[]).includes(type)) return apiError(RESULT.BAD_PARAM, `type은 ${SPORT_TYPES.join("·")} 중 하나입니다`);
  if (bookable && bookable !== "true" && bookable !== "false") return apiError(RESULT.BAD_PARAM, "bookable은 true 또는 false입니다");
  if (!Number.isInteger(page) || page < 1) return apiError(RESULT.BAD_PARAM, "page는 1 이상의 정수입니다");
  if (!Number.isInteger(size) || size < 1 || size > 100) return apiError(RESULT.BAD_PARAM, "size는 1~100입니다");

  let query = serverSupabase
    .from("resources")
    .select(SERVICE_COLUMNS, { count: "exact" })
    .eq("source", "seoul")
    .eq("category", "sports")
    .eq("status", "approved");
  if (sigungu) query = query.eq("sigungu", sigungu);
  if (type) query = query.eq("class_name", `체육시설 > ${type}`);
  if (bookable) query = query.eq("bookable", bookable === "true");
  if (keyword) query = query.or(`name.ilike.*${keyword}*,address_detail.ilike.*${keyword}*`);

  const from = (page - 1) * size;
  const { data, count, error } = await query
    .order("sigungu", { ascending: true, nullsFirst: false })
    .order("name", { ascending: true })
    .range(from, from + size - 1);
  if (error) return apiError(RESULT.SERVER);

  const items = (data as unknown as ServiceRow[]).map(toService);
  return apiOk({ total_count: count ?? items.length, page, size, items }, items.length === 0, auth.quota);
}
