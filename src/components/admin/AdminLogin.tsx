"use client";

import { useState } from "react";
import { inputCls, primaryBtn } from "../ui";

export default function AdminLogin() {
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  return (
    <main className="flex flex-1 items-center justify-center bg-gray-50 px-4 py-16">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSending(true);
          setError(null);
          const res = await fetch("/api/admin/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ id, password }),
          });
          if (res.ok) {
            const next = new URLSearchParams(window.location.search).get("next");
            // 다른 사이트로 넘어가지 않도록 관리자 주소만 허용
            window.location.href = next?.startsWith("/admin") && !next.startsWith("/admin/login") ? next : "/admin";
            return;
          }
          setError((await res.json().catch(() => ({}))).error ?? "로그인하지 못했어요.");
          setSending(false);
        }}
        className="w-full max-w-sm space-y-4 rounded-2xl border border-gray-200 bg-white p-6 shadow-sm"
      >
        <div>
          <h1 className="text-xl font-bold text-gray-900">관리자 로그인</h1>
          <p className="mt-1 text-sm text-gray-600">서로서로 운영 관리자 전용 화면이에요.</p>
        </div>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">아이디</span>
          <input required autoComplete="username" value={id} onChange={(e) => setId(e.target.value)} className={inputCls} />
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">비밀번호</span>
          <input required type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={inputCls} />
        </label>
        {error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
        <button disabled={sending} className={`${primaryBtn} w-full py-3 text-base`}>
          {sending ? "확인 중…" : "로그인"}
        </button>
      </form>
    </main>
  );
}
