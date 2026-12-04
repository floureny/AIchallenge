// Open API 공통 (서버 전용): 인증키 확인, 응답 형식, CORS
// 서울시 체육시설 예약 정보만 제공한다. 시간대별 빈자리는 내부 테스트용 가데이터(data_kind = sample).
import { createHash, randomBytes } from "node:crypto";
import { serverSupabase } from "../server-guard";

export const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, OPTIONS",
  "Access-Control-Allow-Headers": "X-API-Key, Content-Type",
  "Access-Control-Max-Age": "86400",
};

export const NOTICE =
  "시간대별 예약 현황(slots)은 내부 테스트용 가상 데이터입니다. 실제 예약은 booking_url(서울시 공공서비스예약)에서 진행하세요.";

// 공공데이터 OpenAPI와 같은 결과 코드
export const RESULT = {
  OK: { code: "INFO-000", message: "정상 처리되었습니다.", status: 200 },
  EMPTY: { code: "INFO-200", message: "해당하는 데이터가 없습니다.", status: 200 },
  NO_KEY: { code: "ERROR-300", message: "인증키가 없습니다. ?key= 또는 X-API-Key 헤더로 보내 주세요.", status: 401 },
  BAD_KEY: { code: "ERROR-301", message: "인증키가 올바르지 않습니다.", status: 401 },
  REVOKED: { code: "ERROR-302", message: "사용이 중지된 인증키입니다.", status: 403 },
  LIMIT: { code: "ERROR-337", message: "오늘 호출 한도를 모두 사용했습니다. 내일(한국 시간 0시) 다시 시도해 주세요.", status: 429 },
  BAD_PARAM: { code: "ERROR-400", message: "요청 값이 올바르지 않습니다.", status: 400 },
  NOT_FOUND: { code: "ERROR-404", message: "해당 자원을 찾을 수 없습니다.", status: 404 },
  SERVER: { code: "ERROR-500", message: "서버 오류입니다. 잠시 후 다시 시도해 주세요.", status: 500 },
} as const;
type Result = (typeof RESULT)[keyof typeof RESULT];

export function apiError(r: Result, detail?: string) {
  return Response.json(
    { result: { code: r.code, message: detail ? `${r.message} (${detail})` : r.message } },
    { status: r.status, headers: { ...CORS_HEADERS, "Cache-Control": "no-store" } },
  );
}

export function apiOk(body: Record<string, unknown>, empty = false, quota?: Quota) {
  const r = empty ? RESULT.EMPTY : RESULT.OK;
  const headers: Record<string, string> = { ...CORS_HEADERS, "Cache-Control": "no-store" };
  if (quota) {
    headers["X-RateLimit-Limit"] = String(quota.limit);
    headers["X-RateLimit-Remaining"] = String(quota.remaining);
  }
  return Response.json(
    { result: { code: r.code, message: r.message }, data_kind: "sample", notice: NOTICE, ...body },
    { status: 200, headers },
  );
}

export const preflight = () => new Response(null, { status: 204, headers: CORS_HEADERS });

export const hashKey = (key: string) => createHash("sha256").update(key).digest("hex");
export const newKey = () => randomBytes(20).toString("hex"); // 40자

type Quota = { limit: number; remaining: number };

// 인증키 확인 + 오늘 호출 수 1 증가. 실패하면 바로 돌려줄 응답을 준다
export async function checkKey(request: Request): Promise<{ quota: Quota } | { error: Response }> {
  const url = new URL(request.url);
  const key = (request.headers.get("x-api-key") ?? url.searchParams.get("key") ?? "").trim();
  if (!key) return { error: apiError(RESULT.NO_KEY) };
  if (!/^[0-9a-f]{40}$/i.test(key)) return { error: apiError(RESULT.BAD_KEY) };

  const { data, error } = await serverSupabase.rpc("openapi_use_key", {
    p_token: process.env.SUBMIT_TOKEN,
    p_key_hash: hashKey(key.toLowerCase()),
  });
  if (error) return { error: apiError(RESULT.SERVER) };
  const r = data as { code: string; limit?: number; remaining?: number };
  if (r.code === "invalid") return { error: apiError(RESULT.BAD_KEY) };
  if (r.code === "revoked") return { error: apiError(RESULT.REVOKED) };
  if (r.code === "limit") return { error: apiError(RESULT.LIMIT) };
  return { quota: { limit: r.limit ?? 0, remaining: r.remaining ?? 0 } };
}

// ---------- 요청 값 ----------
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export const todayKst = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const isDate = (v: string) => DATE_RE.test(v) && !Number.isNaN(Date.parse(`${v}T00:00:00Z`));
export const isTime = (v: string) => TIME_RE.test(v);
export const isUuid = (v: string) => /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

// 종목 (서울시 공공서비스예약 소분류). class_name = '체육시설 > 테니스장'
export const SPORT_TYPES = [
  "테니스장", "풋살장", "축구장", "농구장", "족구장", "파크골프장", "체육관", "배드민턴장",
  "야구장", "다목적경기장", "배구장", "탁구장", "수영장", "피클볼장", "운동장", "교육시설",
] as const;

// 시·군·구 이름 형식 (서울시가 운영하는 고양시 등 시설도 있어 목록 대신 형식만 본다)
export const isSigungu = (v: string) => /^[가-힣]{1,6}(구|시|군)$/.test(v);


// ---------- 응답 항목 ----------
export const SERVICE_COLUMNS =
  "id, external_id, name, class_name, address, address_detail, sigungu, lat, lng, fee, is_free, open_hours, target, contact, " +
  "apply_status, bookable, apply_start_at, apply_end_at, use_start_date, use_end_date, booking_url, image_url, updated_at, " +
  "resource_schedules(place_key, weekdays, open_time, close_time, slot_minutes, valid_from, valid_to)";

type Schedule = {
  place_key: string; weekdays: number[]; open_time: string; close_time: string; slot_minutes: number;
  valid_from: string | null; valid_to: string | null;
};
export type ServiceRow = {
  id: string; external_id: string; name: string; class_name: string | null; address: string | null; address_detail: string | null;
  sigungu: string | null; lat: number | null; lng: number | null; fee: string | null; is_free: boolean | null;
  open_hours: string | null; target: string | null; contact: string | null; apply_status: string | null; bookable: boolean | null;
  apply_start_at: string | null; apply_end_at: string | null; use_start_date: string | null; use_end_date: string | null;
  booking_url: string | null; image_url: string | null; updated_at: string;
  resource_schedules: Schedule | Schedule[] | null;
  description?: string | null;
};

const hm = (t: string | null | undefined) => (t ? t.slice(0, 5) : null);

export function toService(r: ServiceRow) {
  const s = Array.isArray(r.resource_schedules) ? r.resource_schedules[0] : r.resource_schedules;
  return {
    id: r.id,
    service_id: r.external_id,
    name: r.name,
    type: r.class_name?.replace(/^체육시설 > /, "") ?? null,
    facility: s?.place_key ?? r.address_detail,
    sigungu: r.sigungu,
    address: r.address,
    lat: r.lat,
    lng: r.lng,
    fee: r.fee,
    is_free: r.is_free,
    open_hours: r.open_hours,
    target: r.target,
    contact: r.contact,
    apply_status: r.apply_status,
    bookable: r.bookable,
    apply_period: { start: r.apply_start_at, end: r.apply_end_at },
    use_period: { start: r.use_start_date, end: r.use_end_date },
    schedule: s
      ? { weekdays: s.weekdays, open_time: hm(s.open_time), close_time: hm(s.close_time), slot_minutes: s.slot_minutes }
      : null,
    booking_url: r.booking_url,
    image_url: r.image_url,
    updated_at: r.updated_at,
  };
}

// 서울시 안내문은 HTML 조각과 문자 참조가 섞여 있다 → 읽을 수 있는 글로
export function cleanText(s: string | null | undefined) {
  if (!s) return null;
  return s
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "")
    .replace(/&diams;/g, "◆").replace(/&lsquo;|&rsquo;/g, "'").replace(/&ldquo;|&rdquo;/g, '"')
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export const slotOut = (s: { slot_date: string; start_time: string; end_time: string | null; status: string; remaining?: number | null }) => ({
  date: s.slot_date,
  start: hm(s.start_time),
  end: hm(s.end_time),
  status: s.status,
});
