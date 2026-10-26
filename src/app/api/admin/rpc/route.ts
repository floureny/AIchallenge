// 관리자 화면 → 관리자 DB 함수. 세션 쿠키를 확인하고 허용한 함수만 부른다.
import { isAdminRequest } from "@/lib/admin/auth";
import { ADMIN_FUNCTIONS, AdminRpcError, adminRpc, type AdminFunction } from "@/lib/admin/rpc-server";
import { readJson } from "@/lib/server-guard";

export const maxDuration = 60;

export async function POST(request: Request) {
  if (!isAdminRequest(request)) return Response.json({ error: "로그인이 필요해요." }, { status: 401 });
  const body = await readJson<{ fn?: string; args?: Record<string, unknown> }>(request);
  if (!body?.fn || !(ADMIN_FUNCTIONS as readonly string[]).includes(body.fn) || body.fn.startsWith("link_check_")) {
    return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });
  }
  try {
    const data = await adminRpc(body.fn as AdminFunction, body.args ?? {});
    return Response.json({ data });
  } catch (e) {
    const message = e instanceof AdminRpcError || e instanceof Error ? e.message : "처리 중 오류가 발생했어요.";
    return Response.json({ error: message }, { status: 400 });
  }
}
