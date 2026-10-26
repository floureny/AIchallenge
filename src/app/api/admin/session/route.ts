// 관리자 화면이 처음 열릴 때 로그인 상태와 데이터 모드(예시/실제)를 확인한다
import { isAdminRequest } from "@/lib/admin/auth";
import { isMockMode } from "@/lib/admin/rpc-server";

export async function GET(request: Request) {
  if (!isAdminRequest(request)) return Response.json({ ok: false }, { status: 401 });
  return Response.json({ ok: true, mock: isMockMode() });
}
