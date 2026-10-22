// 바꿈터 글쓰기: 캡차 확인 → DB 함수(1일 10건 제한·입력값 검증) 호출
import { verifyCaptcha } from "@/lib/captcha";
import { clientIpHash, dbErrorResponse, readJson, serverSupabase } from "@/lib/server-guard";

export async function POST(request: Request) {
  const body = await readJson<{ post?: Record<string, unknown>; captchaToken?: string; captchaAnswer?: string }>(request);
  if (!body) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const captcha = verifyCaptcha(body.captchaToken ?? "", body.captchaAnswer ?? "");
  if (!captcha.ok) return Response.json({ error: captcha.reason, captcha: true }, { status: 400 });

  const { data, error } = await serverSupabase.rpc("create_trade_post", {
    p_token: process.env.SUBMIT_TOKEN,
    p: body.post ?? {},
    p_ip_hash: clientIpHash(request.headers),
    p_jti: captcha.jti,
  });
  if (error) return dbErrorResponse(error, "오늘 쓸 수 있는 글(10건)을 모두 썼어요. 내일 다시 써 주세요.");
  return Response.json({ id: data as string });
}
