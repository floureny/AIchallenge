// 예약 링크 점검 (서버 전용): 점검할 주소를 DB에서 받아 HEAD(안 되면 GET)로 확인하고 결과를 저장한다.
// 관공서 누리집은 봇·해외 접속을 막는 곳이 많아, 접근 거부(401·403·405·429)는 '살아 있음'으로 본다.
import { adminRpc, isMockMode } from "./rpc-server";

type Result = { url: string; ok: boolean; status_code: number | null; error: string | null; final_url: string | null };

const TIMEOUT_MS = 10_000;
const CONCURRENCY = 12;
const PER_HOST = 2; // 같은 사이트에 동시에 너무 많이 접속하면 응답이 늦어져 정상 링크도 실패로 잡힌다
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
    const err = e as Error & { cause?: { code?: string; message?: string } };
    const code = err.cause?.code;
    const error =
      err.name === "TimeoutError" ? `응답 없음 (${TIMEOUT_MS / 1000}초 초과)`
      : code === "ENOTFOUND" ? "도메인을 찾을 수 없음 (ENOTFOUND)"
      : code === "ECONNREFUSED" ? "연결 거부"
      : code === "ECONNRESET" || code === "UND_ERR_SOCKET" ? "연결이 끊김 (사이트가 접속을 거절)"
      : code === "UND_ERR_CONNECT_TIMEOUT" ? "연결 시간 초과"
      : code?.startsWith("CERT") || code?.includes("TLS") || code?.startsWith("ERR_TLS") ? `보안 인증서 오류 (${code})`
      : code ? `${err.message} (${code})`.slice(0, 200)
      : (err.cause?.message ?? err.message).slice(0, 200);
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

const hostOf = (url: string) => url.match(/^https?:\/\/([^/]+)/i)?.[1]?.toLowerCase() ?? url;

// 사이트별로 번갈아 섞는다 (한 사이트 링크가 몰려 있어도 고르게 점검)
function interleaveByHost(urls: string[]) {
  const groups = new Map<string, string[]>();
  for (const u of urls) groups.set(hostOf(u), [...(groups.get(hostOf(u)) ?? []), u]);
  const lists = [...groups.values()];
  const out: string[] = [];
  for (let i = 0; out.length < urls.length; i++) for (const l of lists) if (l[i]) out.push(l[i]);
  return out;
}

export async function runLinkCheck(limit: number, deadlineMs: number) {
  const queue = interleaveByHost((await adminRpc<{ url: string }[]>("link_check_queue", { p_limit: limit })).map((r) => r.url));
  const queued = queue.length;
  const started = Date.now();
  const results: Result[] = [];
  let saved = 0;
  let saving = Promise.resolve();
  // 100건 모일 때마다 저장 (자동 점검이 실행 시간 제한에 걸려 끊겨도 점검한 만큼은 남는다)
  const flush = (all = false) => {
    while (results.length - saved >= 100 || (all && results.length > saved)) {
      const batch = results.slice(saved, saved + 100);
      saved += batch.length;
      saving = saving.then(() => adminRpc("link_check_save", { p_rows: batch }).then(() => {}));
    }
    return saving;
  };
  const busy = new Map<string, number>(); // 사이트별 지금 접속 중인 수
  const worker = async () => {
    while (queue.length && Date.now() - started < deadlineMs) {
      // 접속 중인 수가 한도보다 적은 사이트의 링크를 고른다. 없으면 잠깐 기다린다
      const i = queue.findIndex((u) => (busy.get(hostOf(u)) ?? 0) < PER_HOST);
      if (i < 0) {
        await new Promise((r) => setTimeout(r, 100));
        continue;
      }
      const [url] = queue.splice(i, 1);
      const host = hostOf(url);
      busy.set(host, (busy.get(host) ?? 0) + 1);
      try {
        results.push(isMockMode() ? simulate(url) : await checkUrl(url));
        flush();
      } finally {
        busy.set(host, (busy.get(host) ?? 1) - 1);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await flush(true);
  return { queued, checked: results.length, failed: results.filter((r) => !r.ok).length };
}
