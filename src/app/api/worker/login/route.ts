// 현장 작업자 로그인 → 작업자 세션 쿠키
import { checkWorkerCredentials, createWorkerCookie, loginBlocked, recordLoginFailure } from "@/lib/admin/auth";
import { clientIpHash, readJson } from "@/lib/server-guard";

export async function POST(request: Request) {
  const body = await readJson<{ id?: string; password?: string }>(request);
  if (!body) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const key = `worker|${clientIpHash(request.headers)}`;
  if (loginBlocked(key)) {
    return Response.json({ error: "로그인 실패가 많아 10분 동안 막혔어요. 잠시 후 다시 시도해 주세요." }, { status: 429 });
  }
  const id = (body.id ?? "").trim().toLowerCase();
  if (!checkWorkerCredentials(id, body.password ?? "")) {
    recordLoginFailure(key);
    await new Promise((r) => setTimeout(r, 800));
    return Response.json({ error: "아이디 또는 비밀번호가 맞지 않아요." }, { status: 401 });
  }
  return Response.json({ ok: true, worker: id }, { headers: { "Set-Cookie": createWorkerCookie(id) } });
}
