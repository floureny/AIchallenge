"use client";

// 육아용품 '대여 현황': 보유 물품 하나하나를 점으로 (● 대여 가능 · ○ 대여·예약 중 · ◐ 소독·검수 중)
// 모두 대여 중이면 '재고 없음(0)'. 색만으로 구분하지 않도록 기호와 글자를 함께 쓴다.
import { useEffect, useState } from "react";
import { fmtDay, getBabyStock, type BabyStock } from "@/lib/baby";
import type { Resource } from "@/lib/types";

const GOOD = "#0ca30c";

export function BabyStockSummary({
  available,
  total,
  inUse,
  preparing,
  nextDue,
  big,
}: {
  available: number;
  total: number;
  inUse?: number;
  preparing?: number;
  nextDue: string | null;
  big?: boolean;
}) {
  const busy = inUse ?? total - available - (preparing ?? 0);
  const prep = preparing ?? 0;
  const dots = [...Array(available).fill("a"), ...Array(Math.max(busy, 0)).fill("b"), ...Array(prep).fill("p")];
  const empty = available === 0;
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 ${big ? "text-base" : "text-sm"}`}>
      {empty ? (
        <span className={`rounded-md bg-gray-900 px-2 py-0.5 font-bold text-white ${big ? "text-base" : "text-xs"}`}>재고 없음 (0)</span>
      ) : (
        <span className="font-bold text-success-700">✓ 대여 가능 {available}</span>
      )}
      <span className="text-gray-500">/ 보유 {total}</span>
      <span className="flex gap-1" aria-hidden>
        {dots.slice(0, 12).map((k, i) => (
          <span
            key={i}
            className={`inline-block rounded-full ${big ? "h-3.5 w-3.5" : "h-2.5 w-2.5"}`}
            style={
              k === "a"
                ? { background: GOOD }
                : k === "b"
                  ? { background: "#fff", boxShadow: "inset 0 0 0 2px #8a949e" }
                  : { background: "linear-gradient(90deg, #8a949e 50%, #fff 50%)", boxShadow: "inset 0 0 0 2px #8a949e" }
            }
          />
        ))}
      </span>
      {empty && nextDue && <span className="text-gray-700">다음 반납 예정 {fmtDay(nextDue)}</span>}
    </div>
  );
}

// 카드 공통 칸 안에 들어가는 육아용품 대여 현황
export default function BabyStockPanel({
  resource,
  stock,
  external,
  compact,
}: {
  resource: Resource;
  stock?: BabyStock | null; // undefined: 아직 모름
  external?: boolean; // 목록이 한꺼번에 불러와 넘겨줌
  compact?: boolean;
}) {
  const [own, setOwn] = useState<{ id: string; value: BabyStock | null } | null>(null);
  useEffect(() => {
    if (external || stock !== undefined) return;
    let alive = true;
    getBabyStock([resource.id])
      .then((m) => alive && setOwn({ id: resource.id, value: m.get(resource.id) ?? null }))
      .catch(() => alive && setOwn({ id: resource.id, value: null }));
    return () => {
      alive = false;
    };
  }, [external, stock, resource.id]);
  const s = stock !== undefined ? stock : own?.id === resource.id ? own.value : undefined;

  return (
    <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50/60 p-2.5" onClick={(e) => !compact && e.stopPropagation()}>
      <div className="flex items-center gap-1.5 text-xs">
        <span aria-hidden>📦</span>
        <b className="text-gray-800">대여 현황</b>
        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">내부 테스트용 가상 데이터</span>
      </div>
      <div className="mt-1.5">
        {s === undefined ? (
          <span className="animate-pulse text-xs text-gray-400">불러오는 중…</span>
        ) : s === null ? (
          <span className="text-xs text-gray-500">대여 현황을 불러오지 못했어요</span>
        ) : (
          <BabyStockSummary available={s.available} total={s.total} inUse={s.in_use} preparing={s.preparing} nextDue={s.next_due} />
        )}
      </div>
      {!compact && s && (
        <>
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-gray-600" aria-hidden>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: GOOD }} />
              대여 가능
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ boxShadow: "inset 0 0 0 2px #8a949e" }} />
              대여·예약 중
            </span>
            <span className="flex items-center gap-1">
              <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: "linear-gradient(90deg, #8a949e 50%, #fff 50%)", boxShadow: "inset 0 0 0 2px #8a949e" }} />
              소독·검수 중
            </span>
          </div>
          <p className="mt-1 text-xs text-gray-600">
            대여 {s.rental_days}일 · 1인 1점 · 소유 광진구 · 관리 {resource.provider}
          </p>
          {resource.booking_url && (
            <a href={resource.booking_url} onClick={(e) => e.stopPropagation()} className="mt-2 inline-block rounded-lg bg-primary-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-600">
              {s.available > 0 ? "대여 신청 →" : "다른 거점·대안 보기 →"}
            </a>
          )}
        </>
      )}
    </div>
  );
}
