// 바꿈터 댓글: 같은 접속지 하루 30건까지 (DB 함수에서 제한)
import { TRADE_ENABLED } from "@/lib/features";
import { clientIpHash, dbErrorResponse, readJson, serverSupabase } from "@/lib/server-guard";

export async function POST(request: Request) {
  if (!TRADE_ENABLED) return Response.json({ error: "바꿈터는 지금 운영하지 않아요." }, { status: 404 });
  const body = await readJson<{ postId?: string; comment?: Record<string, unknown> }>(request);
  if (!body?.postId) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const { data, error } = await serverSupabase.rpc("add_trade_comment", {
    p_token: process.env.SUBMIT_TOKEN,
    p_post_id: body.postId,
    p: body.comment ?? {},
    p_ip_hash: clientIpHash(request.headers),
  });
  if (error) return dbErrorResponse(error, "오늘 쓸 수 있는 댓글(30건)을 모두 썼어요.");
  return Response.json({ id: data as string });
}
