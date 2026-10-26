// 예약 링크 점검 (서버 전용): 점검할 주소를 DB에서 받아 HEAD(안 되면 GET)로 확인하고 결과를 저장한다.
// 관공서 누리집은 봇·해외 접속을 막는 곳이 많아, 접근 거부(401·403·405·429)는 '살아 있음'으로 본다.
import { adminRpc, isMockMode } from "./rpc-server";

type Result = { url: string; ok: boolean; status_code: number | null; error: string | null; final_url: string | null };

const TIMEOUT_MS = 10_000;
const CONCURRENCY = 12;
const ALIVE = new Set([401, 403, 405, 429]);
const UA = "Mozilla/5.0 (compatible; SeoroseroLinkCheck/1.0; +https://aichallenge.shop)";

async function request(url: string, method: "HEAD" | "GET") {
  const res = await fetch(url, {
    method,
    redirect: "follow",
    signal: AbortSignal.timeout(TIMEOUT_MS),
    headers: { "User-Agent": UA, Accept: "text/html,*/*" },
  });
  if (method === "GET") res.body?.cancel().catch(() => {}); // 본문은 받지 않는다
  return res;
}

export async function checkUrl(url: string): Promise<Result> {
  try {
    let res = await request(url, "HEAD");
    // HEAD를 지원하지 않는 서버가 많아 실패하면 GET으로 한 번 더
    if (res.status >= 400 && !ALIVE.has(res.status)) res = await request(url, "GET");
    else if (res.status === 405) res = await request(url, "GET");
    const ok = res.status < 400 || ALIVE.has(res.status);
    return { url, ok, status_code: res.status, error: ok ? null : res.statusText || `HTTP ${res.status}`, final_url: res.url !== url ? res.url : null };
  } catch (e) {
    const err = e as Error & { cause?: { code?: string } };
    const code = err.cause?.code;
    const error =
      err.name === "TimeoutError" ? `응답 없음 (${TIMEOUT_MS / 1000}초 초과)`
      : code === "ENOTFOUND" ? "도메인을 찾을 수 없음 (ENOTFOUND)"
      : code === "ECONNREFUSED" ? "연결 거부"
      : code?.startsWith("CERT") || code?.includes("TLS") ? `보안 인증서 오류 (${code})`
      : err.message.slice(0, 200);
    return { url, ok: false, status_code: null, error, final_url: null };
  }
}

// 예시 데이터 모드: 실제로 접속하지 않고 결과만 흉내 낸다
function simulate(url: string): Result {
  const bad = /uiwang|wonju/.test(url) ? 0.6 : 0.04;
  return Math.random() < bad
    ? { url, ok: false, status_code: 404, error: "Not Found", final_url: null }
    : { url, ok: true, status_code: 200, error: null, final_url: null };
}

export async function runLinkCheck(limit: number, deadlineMs: number) {
  const queue = (await adminRpc<{ url: string }[]>("link_check_queue", { p_limit: limit })).map((r) => r.url);
  const started = Date.now();
  const results: Result[] = [];
  let next = 0;
  const worker = async () => {
    while (next < queue.length && Date.now() - started < deadlineMs) {
      const url = queue[next++];
      results.push(isMockMode() ? simulate(url) : await checkUrl(url));
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  // 100건씩 저장
  for (let i = 0; i < results.length; i += 100) await adminRpc("link_check_save", { p_rows: results.slice(i, i + 100) });
  return { queued: queue.length, checked: results.length, failed: results.filter((r) => !r.ok).length };
}
