// 개인 물품 등록 신청 (육아용품 대여 품목 외): 캡차 확인 → DB 함수(1일 10건 제한·입력값 검증)
import { verifyCaptcha } from "@/lib/captcha";
import { clientIpHash, dbErrorResponse, readJson, serverSupabase } from "@/lib/server-guard";

export async function POST(request: Request) {
  const body = await readJson<{ form?: Record<string, unknown>; captchaToken?: string; captchaAnswer?: string }>(request);
  if (!body) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const captcha = verifyCaptcha(body.captchaToken ?? "", body.captchaAnswer ?? "");
  if (!captcha.ok) return Response.json({ error: captcha.reason, captcha: true }, { status: 400 });

  const { data, error } = await serverSupabase.rpc("submit_personal_goods", {
    p_token: process.env.SUBMIT_TOKEN,
    p: body.form ?? {},
    p_ip_hash: clientIpHash(request.headers),
    p_jti: captcha.jti,
  });
  if (error) return dbErrorResponse(error, "오늘 신청할 수 있는 횟수(10건)를 모두 사용했어요. 내일 다시 신청해 주세요.");
  return Response.json({ receiptNo: data as string });
}
