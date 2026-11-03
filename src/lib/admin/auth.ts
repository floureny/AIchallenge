// 관리자 로그인·세션 (서버 전용). 계정은 요청에 따라 코드에 고정했다.
// 세션은 만료 시각을 ADMIN_TOKEN으로 서명한 httpOnly 쿠키로 둔다.
import { createHmac, timingSafeEqual } from "node:crypto";

const ADMIN_ID = "admin";
const ADMIN_PASSWORD = "wjdqn24";

export const SESSION_COOKIE = "seorosero_admin";
const SESSION_HOURS = 12;

function secret() {
  const s = process.env.ADMIN_TOKEN;
  if (!s) throw new Error("ADMIN_TOKEN 환경변수가 없어요.");
  return s;
}

const sign = (value: string) => createHmac("sha256", secret()).update(value).digest("base64url");

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

export function checkCredentials(id: string, password: string) {
  // 둘 다 비교해서 어느 쪽이 틀렸는지 응답 시간으로 드러나지 않게
  const idOk = safeEqual(id.trim(), ADMIN_ID);
  const pwOk = safeEqual(password, ADMIN_PASSWORD);
  return idOk && pwOk;
}

export function createSessionCookie() {
  const exp = String(Date.now() + SESSION_HOURS * 3600_000);
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${SESSION_COOKIE}=${exp}.${sign(exp)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}`;
}

export const clearSessionCookie = () => `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

export function isAdminRequest(request: Request) {
  const raw = request.headers
    .get("cookie")
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${SESSION_COOKIE}=`))
    ?.slice(SESSION_COOKIE.length + 1);
  if (!raw) return false;
  const [exp, sig] = raw.split(".");
  if (!exp || !sig || !safeEqual(sig, sign(exp))) return false;
  return Number(exp) > Date.now();
}

// ---------- 현장 작업자 (육아용품 모음터) ----------
// 요청에 따라 아이디는 사용자별, 비밀번호는 하나로 고정했다. 회원가입이 생기면 이 목록을 대신한다.
export const WORKER_IDS = ["worker01", "worker02", "worker03", "worker04", "worker05"];
const WORKER_PASSWORD = "wjdqn24";
export const WORKER_COOKIE = "seorosero_worker";

export function checkWorkerCredentials(id: string, password: string) {
  const known = WORKER_IDS.some((w) => safeEqual(id.trim().toLowerCase(), w));
  const pwOk = safeEqual(password, WORKER_PASSWORD);
  return known && pwOk;
}

export function createWorkerCookie(id: string) {
  const value = `${id}.${Date.now() + SESSION_HOURS * 3600_000}`;
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${WORKER_COOKIE}=${value}.${sign(`worker|${value}`)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}${secure}`;
}

export const clearWorkerCookie = () => `${WORKER_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0`;

// 로그인한 작업자 아이디 (없으면 null)
export function workerFromRequest(request: Request) {
  const raw = request.headers
    .get("cookie")
    ?.split(";")
    .map((c) => c.trim())
    .find((c) => c.startsWith(`${WORKER_COOKIE}=`))
    ?.slice(WORKER_COOKIE.length + 1);
  if (!raw) return null;
  const [id, exp, sig] = raw.split(".");
  if (!id || !exp || !sig || !WORKER_IDS.includes(id)) return null;
  if (!safeEqual(sig, sign(`worker|${id}.${exp}`)) || Number(exp) <= Date.now()) return null;
  return id;
}

// 로그인 실패가 이어지면 잠시 막는다 (접속지별 10분에 5회)
const failures = new Map<string, number[]>();
export function loginBlocked(key: string) {
  const recent = (failures.get(key) ?? []).filter((t) => t > Date.now() - 10 * 60_000);
  failures.set(key, recent);
  return recent.length >= 5;
}
export function recordLoginFailure(key: string) {
  failures.set(key, [...(failures.get(key) ?? []), Date.now()]);
}
