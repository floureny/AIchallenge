// Open API: 조건에 맞는 빈 시간 찾기 (시설마다 빈 시간이 가장 많은 서비스 하나)
// GET /api/openapi/v1/slots/available?key=…&date=2026-12-05&sigungu=마포구&type=풋살장&time_from=19:00&time_to=23:00
import { serverSupabase } from "@/lib/server-guard";
import {
  addDays, apiError, apiOk, checkKey, isDate, isTime, preflight, RESULT, isSigungu, SERVICE_COLUMNS, SPORT_TYPES,
  toService, todayKst, type ServiceRow,
} from "@/lib/openapi/server";

export const OPTIONS = preflight;

type Found = { resource_id: string; place_key: string; free_count: number; total_count: number; slots: { date: string; start: string; end: string; status: string }[] };

export async function GET(request: Request) {
  const auth = await checkKey(request);
  if ("error" in auth) return auth.error;

  const q = new URL(request.url).searchParams;
  const date = q.get("date") || todayKst();
  const to = q.get("to") || date;
  const sigungu = q.get("sigungu")?.trim() || null;
  const type = q.get("type")?.trim() || null;
  const timeFrom = q.get("time_from") || null;
  const timeTo = q.get("time_to") || null;
  const limit = Number(q.get("limit") ?? 10);

  if (!isDate(date) || !isDate(to)) return apiError(RESULT.BAD_PARAM, "date·to는 YYYY-MM-DD 형식입니다");
  if (to < date || to > addDays(date, 6)) return apiError(RESULT.BAD_PARAM, "조회 기간은 최대 7일입니다");
  if (sigungu && !isSigungu(sigungu)) return apiError(RESULT.BAD_PARAM, "sigungu는 자치구 이름입니다. 예) 마포구");
  if (type && !(SPORT_TYPES as readonly string[]).includes(type)) return apiError(RESULT.BAD_PARAM, `type은 ${SPORT_TYPES.join("·")} 중 하나입니다`);
  if ((timeFrom && !isTime(timeFrom)) || (timeTo && !isTime(timeTo))) return apiError(RESULT.BAD_PARAM, "time_from·time_to는 HH:MM 형식입니다");
  if (!Number.isInteger(limit) || limit < 1 || limit > 20) return apiError(RESULT.BAD_PARAM, "limit은 1~20입니다");

  const { data, error } = await serverSupabase.rpc("find_open_slots", {
    p_from: date,
    p_to: to,
    p_class: type,
    p_sigungu: sigungu,
    p_time_from: timeFrom,
    p_time_to: timeTo,
    p_limit: limit,
  });
  if (error) return apiError(RESULT.SERVER);
  const found = ((data ?? []) as Found[]).filter((f) => f.free_count > 0);

  let services = new Map<string, ReturnType<typeof toService>>();
  if (found.length) {
    const { data: rows, error: e2 } = await serverSupabase
      .from("resources")
      .select(SERVICE_COLUMNS)
      .in("id", found.map((f) => f.resource_id))
      .eq("source", "seoul");
    if (e2) return apiError(RESULT.SERVER);
    services = new Map((rows as unknown as ServiceRow[]).map((r) => [r.id, toService(r)]));
  }

  const items = found
    .filter((f) => services.has(f.resource_id))
    .map((f) => ({
      service: services.get(f.resource_id),
      available_count: f.free_count,
      total_count: f.total_count,
      slots: f.slots.filter((s) => s.status === "available").map(({ date: d, start, end, status }) => ({ date: d, start, end, status })),
    }));

  return apiOk(
    { date, to, filters: { sigungu, type, time_from: timeFrom, time_to: timeTo }, total_count: items.length, items },
    items.length === 0,
    auth.quota,
  );
}
