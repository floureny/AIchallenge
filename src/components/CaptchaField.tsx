"use client";

import { forwardRef, useCallback, useEffect, useImperativeHandle, useState } from "react";

export type CaptchaHandle = { refresh: () => void; token: () => string; answer: () => string };

async function loadCaptcha() {
  const res = await fetch("/api/captcha", { cache: "no-store" });
  return (await res.json()) as { token: string; image: string };
}

// 자동 입력 방지 문자. 부모는 ref로 token·answer를 읽고, 실패하면 refresh()로 새로 받는다
const CaptchaField = forwardRef<CaptchaHandle, { note?: string }>(function CaptchaField({ note }, ref) {
  const [captcha, setCaptcha] = useState<{ token: string; image: string } | null>(null);
  const [answer, setAnswer] = useState("");

  const refresh = useCallback(() => {
    setAnswer("");
    loadCaptcha().then(setCaptcha).catch(() => setCaptcha(null));
  }, []);

  useEffect(() => {
    loadCaptcha().then(setCaptcha).catch(() => setCaptcha(null));
  }, []);

  useImperativeHandle(ref, () => ({ refresh, token: () => captcha?.token ?? "", answer: () => answer }), [refresh, captcha, answer]);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-3">
        {captcha ? (
          // 서버가 만든 SVG 데이터 URL
          // eslint-disable-next-line @next/next/no-img-element
          <img src={captcha.image} alt="보안문자 이미지" width={160} height={56} className="rounded-lg border border-gray-200" />
        ) : (
          <div className="grid h-14 w-40 place-items-center rounded-lg border border-gray-200 text-xs text-gray-400">불러오는 중…</div>
        )}
        <button
          type="button"
          onClick={refresh}
          className="rounded-lg border border-gray-300 px-3 py-2 text-sm hover:bg-gray-50"
          aria-label="보안문자 새로고침"
        >
          ↻ 새로고침
        </button>
        <input
          required
          value={answer}
          onChange={(e) => setAnswer(e.target.value.toUpperCase())}
          placeholder="보안문자 5자리"
          maxLength={5}
          autoComplete="off"
          aria-label="보안문자 입력"
          className="w-40 rounded-lg border border-gray-500 bg-white px-3 py-2 font-mono text-sm uppercase tracking-widest outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
        />
      </div>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  );
});

export default CaptchaField;
