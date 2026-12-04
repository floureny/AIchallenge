"use client";

// 카드 공통 '예약 현황' 칸: 나눔터 목록과 AI 추천 카드가 같은 자리에 같은 모양으로 쓴다.
// 서울시 체육시설은 7일 요약 + 고른 날의 시간 막대, 나머지는 '실시간 현황 미제공' 한 줄.
// 빈 시간은 색만으로 구분하지 않는다: 빈 칸 ✓·초록, 예약된 칸 빗금·회색, 운영 안 함은 비워 둔다.
import { useEffect, useState } from "react";
import {
  dayLabel,
  freeRanges,
  getDaySlots,
  getWeekSummaries,
  hasSlots,
  kstToday,
  toMinutes,
  fmtRange,
  type Slot,
  type WeekSummary,
} from "@/lib/slots";
import { isBabyItem, type BabyStock } from "@/lib/baby";
import type { Resource } from "@/lib/types";
import BabyStockPanel from "./baby/BabyStock";

const FREE = "#0ca30c"; // 상태 '좋음' 색 (아이콘·글자와 함께)
const HATCH = "repeating-linear-gradient(135deg, #cdd1d5 0 4px, #e6e8ea 4px 8px)";

export function SampleBadge() {
  return (
    <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800" title="내부 테스트용 예시 데이터예요">
      예시 데이터
    </span>
  );
}

// 하나의 자원 요약을 직접 불러온다 (AI 추천 카드처럼 목록이 아닌 곳)
function useWeekSummary(resource: Resource, from: string, given: WeekSummary | null | undefined, external: boolean) {
  const target = hasSlots(resource) && given === undefined && !external;
  const [state, setState] = useState<{ key: string; value: WeekSummary | null } | null>(null);
  const key = `${resource.id}|${from}`;
  useEffect(() => {
    if (!target) return;
    let alive = true;
    getWeekSummaries([resource.id], from)
      .then((m) => alive && setState({ key, value: m.get(resource.id) ?? null }))
      .catch(() => alive && setState({ key, value: null }));
    return () => {
      alive = false;
    };
  }, [target, resource.id, from, key]);
  if (given !== undefined || external) return given;
  return state?.key === key ? state.value : undefined;
}

type StatusProps = {
  resource: Resource;
  summary?: WeekSummary | null; // undefined: 아직 모름, null: 시간 정보 없음
  focusDate?: string | null; // AI가 물어본 날짜
  compact?: boolean; // 목록에서 접힌 카드: 7일 요약만
  external?: boolean; // 목록처럼 부모가 한꺼번에 불러와 넘겨주는 경우 (직접 불러오지 않음)
  babyStock?: BabyStock | null; // 육아용품 대여 현황 (목록이 한꺼번에 불러옴)
};

// 같은 자리, 자원 종류에 맞는 내용: 육아용품은 대여 현황, 그 밖에는 시간대 예약 현황
export default function ReservationStatus(props: StatusProps) {
  if (isBabyItem(props.resource)) {
    return <BabyStockPanel resource={props.resource} stock={props.babyStock} external={props.external} compact={props.compact} />;
  }
  return <SlotStatus {...props} />;
}

function SlotStatus({ resource, summary, focusDate, compact, external = false }: StatusProps) {
  const today = kstToday();
  // 물어본 날이 이번 주 밖이면 그날이 가운데 오게
  const from = focusDate && focusDate > kstToday(6) ? shiftDate(focusDate, -3) : today;
  const loaded = useWeekSummary(resource, from, summary, external);
  // 시간대(예시)는 하루 한 번 만들고 접수 상태는 그 뒤 동기화로 바뀔 수 있다.
  // 지금 접수중이 아니면(예약마감 등) 예시 빈 칸을 모두 '마감'으로 보여 준다.
  const closedNow = !!resource.apply_status && resource.apply_status !== "접수중";
  const week = loaded && closedNow ? { ...loaded, days: loaded.days.map((d) => ({ ...d, free: 0 })) } : loaded;
  const [picked, setPicked] = useState<string | null>(null);

  if (!hasSlots(resource)) {
    return (
      <Shell>
        <span className="text-gray-500">실시간 현황을 제공하지 않아요 · 예약 페이지에서 확인해 주세요</span>
      </Shell>
    );
  }
  if (week === undefined) {
    return (
      <Shell>
        <span className="animate-pulse text-gray-400">불러오는 중…</span>
      </Shell>
    );
  }
  if (week === null || week.days.every((d) => d.total === 0)) {
    return (
      <Shell>
        <span className="text-gray-500">
          {resource.apply_status && resource.apply_status !== "접수중" && resource.apply_status !== "예약마감"
            ? `지금은 ${resource.apply_status} 상태라 시간대 정보가 없어요`
            : "운영 시간 정보가 없어 시간대를 보여 드릴 수 없어요"}
        </span>
      </Shell>
    );
  }

  const selected = picked ?? (focusDate && week.days.some((d) => d.date === focusDate) ? focusDate : (week.days.find((d) => d.free > 0) ?? week.days[0]).date);
  const sample = week.kind === "sample";

  return (
    <div className="mt-3 rounded-xl border border-gray-200 bg-gray-50/60 p-2.5" onClick={(e) => !compact && e.stopPropagation()}>
      <div className="flex items-center gap-1.5 text-xs">
        <span aria-hidden>📅</span>
        <b className="text-gray-800">예약 현황</b>
        <span className="text-gray-500">· 7일</span>
        {sample && <SampleBadge />}
      </div>
      <WeekStrip days={week.days} selected={compact ? null : selected} onPick={compact ? undefined : setPicked} focusDate={focusDate ?? null} />
      {!compact && <DayTimeline resourceId={resource.id} date={selected} sample={sample} closed={closedNow} />}
    </div>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="mt-3 flex items-center gap-1.5 rounded-xl border border-gray-200 bg-gray-50/60 px-2.5 py-2 text-xs">
      <span aria-hidden>📅</span>
      <b className="shrink-0 text-gray-800">예약 현황</b>
      {children}
    </div>
  );
}

const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

// 7일 요약: 날마다 빈 칸 수와 비율 막대
function WeekStrip({
  days,
  selected,
  onPick,
  focusDate,
}: {
  days: { date: string; free: number; total: number }[];
  selected: string | null;
  onPick?: (d: string) => void;
  focusDate: string | null;
}) {
  return (
    <div className="mt-2 grid grid-cols-7 gap-1" role={onPick ? "radiogroup" : undefined} aria-label="날짜별 빈 시간">
      {days.map((d) => {
        const l = dayLabel(d.date);
        const closed = d.total === 0;
        const full = !closed && d.free === 0;
        const label = closed ? "운영 안 함" : full ? "마감" : `빈 ${d.free}`;
        const isSel = selected === d.date;
        const body = (
          <>
            <span className={`text-[11px] font-semibold ${l.weekend ? "text-primary-700" : "text-gray-700"}`}>
              {l.wd}
              {focusDate === d.date && <span aria-label="물어본 날"> ★</span>}
            </span>
            <span className="text-[10px] text-gray-500">{l.md}</span>
            <span className="mt-1 block h-1.5 w-full overflow-hidden rounded-full bg-gray-200">
              {!closed && <span className="block h-full rounded-full" style={{ width: `${(d.free / d.total) * 100}%`, background: FREE }} />}
            </span>
            <span className={`mt-0.5 text-[10px] font-semibold ${closed ? "text-gray-400" : full ? "text-gray-500" : "text-success-700"}`}>
              {!closed && !full && "✓ "}
              {label}
            </span>
          </>
        );
        const cls = `flex flex-col items-center rounded-lg px-0.5 py-1 ${isSel ? "bg-white ring-2 ring-primary-500" : ""}`;
        return onPick ? (
          <button
            key={d.date}
            type="button"
            role="radio"
            aria-checked={isSel}
            aria-label={`${l.md}(${l.wd}) ${label}`}
            onClick={(e) => {
              e.stopPropagation();
              onPick(d.date);
            }}
            className={`${cls} hover:bg-white`}
          >
            {body}
          </button>
        ) : (
          <div key={d.date} className={cls} title={`${l.md}(${l.wd}) ${label}`}>
            {body}
          </div>
        );
      })}
    </div>
  );
}

// 하루 시간 막대
export function DayTimeline({ resourceId, date, sample, closed = false }: { resourceId: string; date: string; sample: boolean; closed?: boolean }) {
  const [state, setState] = useState<{ key: string; slots: Slot[] | null } | null>(null);
  const key = `${resourceId}|${date}`;
  useEffect(() => {
    let alive = true;
    getDaySlots(resourceId, date)
      .then((slots) => alive && setState({ key, slots }))
      .catch(() => alive && setState({ key, slots: null }));
    return () => {
      alive = false;
    };
  }, [resourceId, date, key]);
  const raw = state?.key === key ? state.slots : undefined;
  const slots = closed && raw ? raw.map((s) => ({ ...s, status: s.status === "available" ? ("booked" as const) : s.status })) : raw;
  const l = dayLabel(date);

  if (slots === undefined) return <p className="mt-2 h-16 animate-pulse rounded-lg bg-gray-100" aria-label="시간대 불러오는 중" />;
  if (!slots || slots.length === 0) {
    return <p className="mt-2 rounded-lg bg-white p-3 text-center text-xs text-gray-500">{l.md}({l.wd})은 운영하지 않거나 접수 기간이 아니에요.</p>;
  }

  // 그날 운영 범위를 정시로 맞춰 축을 만든다
  const startMin = Math.floor(Math.min(...slots.map((s) => toMinutes(s.start))) / 60) * 60;
  const endMin = Math.ceil(Math.max(...slots.map((s) => toMinutes(s.end, true))) / 60) * 60;
  const span = Math.max(endMin - startMin, 60);
  const pos = (m: number) => `${((m - startMin) / span) * 100}%`;
  const hours: number[] = [];
  const step = span > 12 * 60 ? 3 : 2;
  for (let h = startMin / 60; h <= endMin / 60; h += step) hours.push(h);
  const free = freeRanges(slots);

  return (
    <div className="mt-2 rounded-lg bg-white p-2.5">
      <div className="flex items-baseline justify-between text-xs">
        <b className="text-gray-900">
          {l.md}({l.wd}) 시간대
        </b>
        <span className="text-gray-500">
          빈 시간 <b className="text-success-700">{slots.filter((s) => s.status === "available").length}</b> / {slots.length}칸
        </span>
      </div>

      {/* 막대 */}
      <div className="relative mt-2 h-9 rounded-md bg-gray-50 ring-1 ring-gray-200" role="img" aria-label={free.length ? `빈 시간 ${free.join(", ")}` : "빈 시간 없음"}>
        {slots.map((s) => {
          const a = toMinutes(s.start);
          const b = toMinutes(s.end, true);
          const isFree = s.status === "available";
          return (
            <div
              key={s.start}
              title={`${fmtRange(s)} ${isFree ? "빈 시간" : s.status === "closed" ? "지난 시간" : "예약됨"}${sample ? " (예시)" : ""}`}
              className="absolute inset-y-1 flex items-center justify-center overflow-hidden rounded-[4px] text-[11px] font-bold text-white"
              style={{ left: `calc(${pos(a)} + 1px)`, width: `calc(${((b - a) / span) * 100}% - 2px)`, background: isFree ? FREE : HATCH }}
            >
              {isFree && (b - a) / span > 0.06 ? "✓" : ""}
            </div>
          );
        })}
      </div>
      {/* 시각 눈금 */}
      <div className="relative mt-1 h-4 text-[10px] text-gray-500" aria-hidden>
        {hours.map((h) => (
          <span key={h} className="absolute -translate-x-1/2" style={{ left: pos(h * 60) }}>
            {h}시
          </span>
        ))}
      </div>

      {/* 빈 시간 글로도 */}
      <div className="mt-1.5 flex flex-wrap gap-1">
        {free.length ? (
          free.map((f) => (
            <span key={f} className="rounded-full border border-success-600 bg-success-50 px-2 py-0.5 text-[11px] font-semibold text-success-700">
              ✓ {f}
            </span>
          ))
        ) : (
          <span className="text-xs text-gray-600">이날은 모두 예약됐어요. 다른 날을 눌러 보세요.</span>
        )}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-gray-600" aria-hidden>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: FREE }} />빈 시간
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-3.5 rounded-sm" style={{ background: HATCH }} />예약됨
        </span>
        <span className="flex items-center gap-1">
          <span className="inline-block h-2.5 w-3.5 rounded-sm bg-gray-50 ring-1 ring-gray-200" />운영 안 함
        </span>
      </div>
      {sample && (
        <p className="mt-2 rounded-md bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
          ⚠ 시간대 정보는 <b>내부 테스트용 예시 데이터</b>예요. 실제 빈자리는 예약 페이지에서 꼭 확인해 주세요.
        </p>
      )}
    </div>
  );
}
