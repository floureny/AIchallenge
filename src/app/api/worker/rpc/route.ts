// 작업자 화면 → 작업자 DB 함수. 개인정보를 돌려주지 않는 worker_* 함수만 부른다.
// 작업자 이름(p_worker)은 쿠키에서 정하고, 화면이 보낸 값은 쓰지 않는다.
import { workerFromRequest } from "@/lib/admin/auth";
import { serverSupabase, readJson } from "@/lib/server-guard";

const NEEDS_WORKER = new Set([
  "worker_receive",
  "worker_inspect",
  "worker_handover",
  "worker_return",
  "worker_sanitized",
  "worker_today",
  // 개인 물품 반입·검수 (0021)
  "worker_goods_receive",
  "worker_goods_inspect",
]);
const ALLOWED = new Set([...NEEDS_WORKER, "worker_lookup", "worker_recall_lookup"]);

export async function GET(request: Request) {
  const worker = workerFromRequest(request);
  return worker ? Response.json({ ok: true, worker }) : Response.json({ ok: false }, { status: 401 });
}

export async function POST(request: Request) {
  const worker = workerFromRequest(request);
  if (!worker) return Response.json({ error: "로그인이 필요해요." }, { status: 401 });
  const body = await readJson<{ fn?: string; args?: Record<string, unknown> }>(request);
  if (!body?.fn || !ALLOWED.has(body.fn)) return Response.json({ error: "잘못된 요청입니다." }, { status: 400 });

  const args = { ...(body.args ?? {}), p_token: process.env.ADMIN_TOKEN, ...(NEEDS_WORKER.has(body.fn) ? { p_worker: worker } : {}) };
  const { data, error } = await serverSupabase.rpc(body.fn, args);
  if (error) {
    const message = /[가-힣]/.test(error.message) ? error.message : "처리 중 오류가 발생했어요.";
    return Response.json({ error: message }, { status: 400 });
  }
  return Response.json({ data });
}
