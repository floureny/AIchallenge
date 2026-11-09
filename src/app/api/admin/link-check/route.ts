// 링크 점검 실행: 관리자 화면의 '지금 점검'(POST) 또는 Vercel 크론(GET, CRON_SECRET)
import { isAdminRequest } from "@/lib/admin/auth";
import { runLinkCheck } from "@/lib/admin/link-check";

export const maxDuration = 300;

export async function GET(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`) {
    return Response.json({ error: "unauthorized" }, { status: 401 });
  }
  // 매일 자동 점검: 실행 시간 제한(300초) 안에 끝나도록 240초까지만 점검한다 (점검한 만큼은 바로바로 저장)
  return Response.json(await runLinkCheck(2000, 240_000));
}

export async function POST(request: Request) {
  if (!isAdminRequest(request)) return Response.json({ error: "로그인이 필요해요." }, { status: 401 });
  try {
    return Response.json(await runLinkCheck(200, 50_000));
  } catch (e) {
    return Response.json({ error: e instanceof Error ? e.message : "점검 중 오류가 발생했어요." }, { status: 400 });
  }
}
