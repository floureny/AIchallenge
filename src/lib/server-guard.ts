// 서버 라우트 공통: 접속 IP 해시, DB 함수 호출용 클라이언트, 오류 메시지 정리 (서버 전용)
import { createClient, type PostgrestError } from "@supabase/supabase-js";
import { hashIp } from "./captcha";

export const serverSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

// 관리자 화면 전용: 대시보드·데이터 품질·중복 찾기처럼 5.9만 건을 집계하는 함수는
// 캐시가 식은 첫 요청에서 공개 키(anon)의 3초 제한을 넘긴다. 서버만 아는 관리 키(service_role, 8초)로 부른다.
// 관리 키가 없으면(로컬 등) 공개 키로 부른다. 관리자 함수는 어느 쪽이든 관리자 토큰(p_token)을 직접 확인한다.
const adminKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
export const adminSupabase = adminKey
  ? createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, adminKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : serverSupabase;

export function clientIpHash(h: Headers) {
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return hashIp(ip);
}

// DB 오류 → 사용자에게 보여 줄 응답
export function dbErrorResponse(error: PostgrestError, limitMessage: string) {
  if (error.message.includes("RATE_LIMIT")) return Response.json({ error: limitMessage }, { status: 429 });
  if (error.message.includes("captcha_jti")) {
    return Response.json({ error: "이미 사용한 보안문자예요. 새로 불러와 주세요.", captcha: true }, { status: 400 });
  }
  // 입력값 검증 메시지(한글)는 그대로, 나머지는 일반 오류로
  const friendly = /[가-힣]/.test(error.message) ? error.message : "처리 중 오류가 발생했어요.";
  return Response.json({ error: friendly }, { status: 400 });
}

export async function readJson<T>(request: Request): Promise<T | null> {
  try {
    return (await request.json()) as T;
  } catch {
    return null;
  }
}
