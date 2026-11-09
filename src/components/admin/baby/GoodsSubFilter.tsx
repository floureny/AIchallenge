"use client";

// 물품 소분류 칩 (전체·육아용품·의류·도서·공구·생활용품·캠핑·레저·기타)
// 물품 대여 현황판·대여 관리·수요·실적 리포트가 같이 쓴다. 고른 값은 주소(?sub=)에 남겨 새로고침해도 유지한다
import { useState } from "react";
import { PERSONAL_CATEGORIES } from "@/lib/personal-items";

export function useGoodsSub(): [string, (v: string) => void] {
  const [sub, setSub] = useState(() => new URLSearchParams(window.location.search).get("sub") ?? "");
  const change = (v: string) => {
    setSub(v);
    const params = new URLSearchParams(window.location.search);
    if (v) params.set("sub", v);
    else params.delete("sub");
    window.history.replaceState(null, "", `${window.location.pathname}${params.size ? `?${params}` : ""}`);
  };
  return [sub, change];
}

export const subLabel = (code: string) => PERSONAL_CATEGORIES.find((c) => c.code === code)?.label ?? "물품";

export default function GoodsSubFilter({ value, onChange, counts }: { value: string; onChange: (v: string) => void; counts?: Record<string, number> }) {
  return (
    <div role="radiogroup" aria-label="물품 소분류" className="flex flex-wrap gap-2">
      {[{ code: "", label: "물품 전체", icon: "📦" }, ...PERSONAL_CATEGORIES].map((c) => {
        const on = value === c.code;
        const n = counts ? (c.code ? counts[c.code] : Object.values(counts).reduce((a, b) => a + b, 0)) : undefined;
        return (
          <button
            key={c.code || "all"}
            role="radio"
            aria-checked={on}
            onClick={() => onChange(c.code)}
            className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm ${
              on ? "border-primary-500 bg-primary-50 font-semibold text-primary-800" : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
            }`}
          >
            <span aria-hidden>{c.icon}</span>
            {c.label}
            {n !== undefined && <span className="text-xs tabular-nums text-gray-500">{n}</span>}
          </button>
        );
      })}
    </div>
  );
}
