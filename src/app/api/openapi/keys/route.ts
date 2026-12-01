// Open API 인증키 발급: 보안문자 확인 → 키 생성(원문은 이 응답에서 한 번만) → DB에는 해시만 저장
import { verifyCaptcha } from "@/lib/captcha";
import { hashKey, newKey } from "@/lib/openapi/server";
import { clientIpHash, dbErrorResponse, readJson, serverSupabase } from "@/lib/server-guard";

export async function POST(request: Request) {
  const body = await readJson<{ org?: string; purpose?: string; agree?: boolean; captchaToken?: string; captchaAnswer?: string }>(request);
  if (!body) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const captcha = verifyCaptcha(body.captchaToken ?? "", body.captchaAnswer ?? "");
  if (!captcha.ok) return Response.json({ error: captcha.reason, captcha: true }, { status: 400 });

  const key = newKey();
  const { data, error } = await serverSupabase.rpc("openapi_issue_key", {
    p_token: process.env.SUBMIT_TOKEN,
    p: { org: body.org ?? "", purpose: body.purpose ?? "", agree: body.agree === true },
    p_key_hash: hashKey(key),
    p_key_prefix: key.slice(0, 8),
    p_ip_hash: clientIpHash(request.headers),
    p_jti: captcha.jti,
  });
  if (error) return dbErrorResponse(error, "오늘 발급할 수 있는 인증키(3개)를 모두 발급했어요. 내일 다시 신청해 주세요.");

  const r = data as { org: string; daily_limit: number; created_at: string };
  return Response.json({ key, org: r.org, dailyLimit: r.daily_limit, createdAt: r.created_at }, { headers: { "Cache-Control": "no-store" } });
}
