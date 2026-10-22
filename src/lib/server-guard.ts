// 서버 라우트 공통: 접속 IP 해시, DB 함수 호출용 클라이언트, 오류 메시지 정리 (서버 전용)
import { createClient, type PostgrestError } from "@supabase/supabase-js";
import { hashIp } from "./captcha";

export const serverSupabase = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
);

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
