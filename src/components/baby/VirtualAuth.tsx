"use client";

// 본인인증 목업: 정식 구축 때 실제 본인인증으로 바꾼다. 내부 테스트에서는 이름·휴대폰만 받고 '가상 인증'으로 표시한다.
import { useState } from "react";
import { Field, inputCls } from "../ui";

export type AuthValue = { name: string; phone: string; verified: boolean };
export const EMPTY_AUTH: AuthValue = { name: "", phone: "", verified: false };

export default function VirtualAuth({ value, onChange }: { value: AuthValue; onChange: (v: AuthValue) => void }) {
  const [checking, setChecking] = useState(false);
  const ready = value.name.trim().length >= 2 && /^01[0-9]-?\d{3,4}-?\d{4}$/.test(value.phone.trim());

  if (value.verified) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-success-600 bg-success-50 p-3 text-sm">
        <span className="text-success-700">
          <b>✓ 본인인증 완료</b> · {value.name} · {value.phone.replace(/^(\d{3})-?(\d{3,4})-?(\d{4})$/, "$1-****-$3")}
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">내부 테스트용 가상 인증</span>
          <button type="button" onClick={() => onChange({ ...value, verified: false })} className="text-xs text-gray-600 underline">
            다시 하기
          </button>
        </span>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-gray-300 p-3">
      <div className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <Field label="이름" required>
          <input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} placeholder="예) 김나눔" className={inputCls} />
        </Field>
        <Field label="휴대폰" required>
          <input
            type="tel"
            value={value.phone}
            onChange={(e) => onChange({ ...value, phone: e.target.value })}
            placeholder="010-0000-0000"
            className={inputCls}
          />
        </Field>
        <button
          type="button"
          disabled={!ready || checking}
          onClick={() => {
            setChecking(true);
            setTimeout(() => {
              setChecking(false);
              onChange({ ...value, verified: true });
            }, 700);
          }}
          className="mb-0.5 rounded-lg bg-gray-900 px-4 py-2 text-sm font-semibold text-white hover:bg-gray-800 disabled:opacity-40"
        >
          {checking ? "인증 중…" : "본인인증"}
        </button>
      </div>
      <p className="mt-2 text-xs text-gray-500">
        <span className="mr-1 rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">내부 테스트용 가상 인증</span>
        내부 테스트용 시제품이라 실제 인증을 하지 않아요. 가명과 가상 번호로 입력해 주세요. 정식 구축 때 휴대폰 본인인증을 연동해요.
      </p>
    </div>
  );
}
