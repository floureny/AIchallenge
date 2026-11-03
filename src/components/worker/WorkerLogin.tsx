"use client";

import { useState } from "react";

export default function WorkerLogin() {
  const [id, setId] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);

  return (
    <main className="flex flex-1 items-center justify-center bg-gray-100 px-4 py-12">
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSending(true);
          setError(null);
          const res = await fetch("/api/worker/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id, password }) });
          if (res.ok) {
            window.location.replace("/worker");
            return;
          }
          setError((await res.json().catch(() => ({}))).error ?? "로그인하지 못했어요.");
          setSending(false);
        }}
        className="w-full max-w-md space-y-5 rounded-3xl bg-white p-7 text-lg shadow-sm"
      >
        <div>
          <p className="text-base text-gray-500">육아용품 모음터</p>
          <h1 className="text-3xl font-bold text-gray-900">현장 작업자 로그인</h1>
        </div>
        <label className="block">
          <span className="mb-1 block font-semibold text-gray-800">아이디</span>
          <input required value={id} onChange={(e) => setId(e.target.value)} autoComplete="username" placeholder="예) worker01" className="w-full rounded-xl border-2 border-gray-400 px-4 py-4 text-xl outline-none focus:border-primary-500" />
        </label>
        <label className="block">
          <span className="mb-1 block font-semibold text-gray-800">비밀번호</span>
          <input required type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" className="w-full rounded-xl border-2 border-gray-400 px-4 py-4 text-xl outline-none focus:border-primary-500" />
        </label>
        {error && <p className="rounded-xl bg-danger-50 p-3 text-danger-700">{error}</p>}
        <button disabled={sending} className="w-full rounded-2xl bg-primary-500 py-5 text-2xl font-bold text-white disabled:opacity-50">
          {sending ? "확인 중…" : "작업 시작"}
        </button>
        <p className="text-sm text-gray-500">작업자 화면에서는 접수번호와 물품 정보만 보여요. 기부자·대여자의 이름과 연락처는 보이지 않아요.</p>
      </form>
    </main>
  );
}
