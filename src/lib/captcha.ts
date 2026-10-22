// 자체 이미지 캡차 (서버 전용)
// 외부 서비스 키 없이 동작한다. 정답은 서버 서명 토큰에 해시로만 담겨 브라우저에 노출되지 않는다.
// 운영 단계에서는 Cloudflare Turnstile 같은 전문 서비스로 바꾸는 것을 권장.

import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

const CHARS = "ABCDEFHJKMNPRSTUVWXY2345678"; // 헷갈리는 글자(0/O, 1/I/L 등) 제외
const LENGTH = 5;
const TTL_MS = 5 * 60 * 1000;

const secret = () => {
  const s = process.env.CAPTCHA_SECRET;
  if (!s) throw new Error("CAPTCHA_SECRET이 설정되지 않았습니다.");
  return s;
};

const sign = (data: string) => createHmac("sha256", secret()).update(data).digest("base64url");
const hashAnswer = (answer: string, jti: string) =>
  createHash("sha256").update(`${jti}:${answer.trim().toUpperCase()}`).digest("base64url");

export function createCaptcha() {
  const code = Array.from({ length: LENGTH }, () => CHARS[randomInt(CHARS.length)]).join("");
  const jti = randomBytes(12).toString("base64url");
  const payload = Buffer.from(JSON.stringify({ jti, h: hashAnswer(code, jti), exp: Date.now() + TTL_MS })).toString("base64url");
  return { token: `${payload}.${sign(payload)}`, svg: renderSvg(code) };
}

// 성공하면 jti(1회용 식별자)를 돌려준다. DB가 jti 중복을 막아 같은 캡차 재사용을 차단한다.
export function verifyCaptcha(token: string, answer: string): { ok: true; jti: string } | { ok: false; reason: string } {
  const [payload, sig] = (token ?? "").split(".");
  if (!payload || !sig) return { ok: false, reason: "보안문자를 다시 불러와 주세요." };
  const expected = Buffer.from(sign(payload));
  const given = Buffer.from(sig);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) {
    return { ok: false, reason: "보안문자를 다시 불러와 주세요." };
  }
  let parsed: { jti: string; h: string; exp: number };
  try {
    parsed = JSON.parse(Buffer.from(payload, "base64url").toString());
  } catch {
    return { ok: false, reason: "보안문자를 다시 불러와 주세요." };
  }
  const { jti, h, exp } = parsed;
  if (Date.now() > exp) return { ok: false, reason: "보안문자 입력 시간이 지났어요. 새로 불러와 주세요." };
  if (hashAnswer(answer ?? "", jti) !== h) return { ok: false, reason: "보안문자가 일치하지 않아요." };
  return { ok: true, jti };
}

// 접속 IP는 원문 대신 HMAC 값만 저장한다 (1일 신청 횟수 제한용)
export function hashIp(ip: string) {
  return createHmac("sha256", secret()).update(`ip:${ip}`).digest("base64url");
}

function renderSvg(code: string) {
  const W = 160, H = 56;
  const rnd = (a: number, b: number) => a + Math.random() * (b - a);
  const ink = ["#063a74", "#0b50d0", "#33363d", "#1c589c"];
  const noise = Array.from(
    { length: 6 },
    () =>
      `<path d="M${rnd(0, W)} ${rnd(0, H)} Q${rnd(0, W)} ${rnd(0, H)} ${rnd(0, W)} ${rnd(0, H)}" stroke="${ink[randomInt(ink.length)]}" stroke-width="${rnd(1, 2).toFixed(1)}" fill="none" opacity="0.5"/>`,
  ).join("");
  const dots = Array.from(
    { length: 30 },
    () => `<circle cx="${rnd(0, W).toFixed(1)}" cy="${rnd(0, H).toFixed(1)}" r="${rnd(0.5, 1.6).toFixed(1)}" fill="#8a949e"/>`,
  ).join("");
  const letters = [...code]
    .map((ch, i) => {
      const x = 18 + i * 28 + rnd(-3, 3);
      const y = 38 + rnd(-5, 5);
      return `<text x="${x.toFixed(1)}" y="${y.toFixed(1)}" font-size="${rnd(26, 32).toFixed(0)}" font-family="monospace" font-weight="700" fill="${ink[randomInt(ink.length)]}" transform="rotate(${rnd(-25, 25).toFixed(0)} ${x.toFixed(1)} ${y.toFixed(1)})">${ch}</text>`;
    })
    .join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="#f4f5f6"/>${dots}${letters}${noise}</svg>`;
}
