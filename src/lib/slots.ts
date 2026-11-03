// 시간대별 예약 현황 (서울시 체육시설). 지금은 예시 데이터(data_kind='sample')이며, 실제 자료가 들어오면 'live'가 된다.
import { supabase } from "./supabase";
import type { Resource } from "./types";

export type SlotStatus = "available" | "booked" | "closed";
export type DataKind = "sample" | "live";
export type Slot = { start: string; end: string; status: SlotStatus; kind: DataKind }; // "HH:MM"
export type DaySummary = { date: string; free: number; total: number };
export type WeekSummary = { kind: DataKind; days: DaySummary[] };

// 시간대 현황이 있는 자원: 서울시 공공서비스예약의 체육시설
export const hasSlots = (r: Pick<Resource, "source" | "category">) => r.source === "seoul" && r.category === "sports";

const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

// 한국 날짜 (YYYY-MM-DD)
export function kstToday(offsetDays = 0) {
  return new Date(Date.now() + 9 * 3600_000 + offsetDays * 86_400_000).toISOString().slice(0, 10);
}
export function dayLabel(date: string) {
  const d = new Date(`${date}T00:00:00Z`);
  return { md: `${d.getUTCMonth() + 1}/${d.getUTCDate()}`, wd: WEEKDAYS[d.getUTCDay()], weekend: d.getUTCDay() % 6 === 0 };
}
export const toMinutes = (hhmm: string, isEnd = false) => {
  const [h, m] = hhmm.split(":").map(Number);
  const v = h * 60 + m;
  return isEnd && v === 0 ? 24 * 60 : v; // 끝 시각 00:00은 자정(24:00)
};
export const fmtRange = (s: Slot) => `${s.start}–${s.end === "00:00" ? "24:00" : s.end}`;

// 붙어 있는 빈 칸은 하나로 합쳐 읽기 쉽게 (예: 10–12, 12–14 → 10–14)
export function freeRanges(slots: Slot[]) {
  const out: { start: string; end: string }[] = [];
  for (const s of slots.filter((x) => x.status === "available")) {
    const last = out.at(-1);
    if (last && last.end === s.start) last.end = s.end;
    else out.push({ start: s.start, end: s.end });
  }
  return out.map((r) => `${r.start}–${r.end === "00:00" ? "24:00" : r.end}`);
}

export async function getWeekSummaries(ids: string[], from = kstToday(), days = 7) {
  const map = new Map<string, WeekSummary>();
  if (!ids.length) return map;
  const { data, error } = await supabase.rpc("slot_week_summary", { p_ids: ids, p_from: from, p_days: days });
  if (error) throw error;
  for (const row of (data ?? []) as { resource_id: string; data_kind: DataKind; days: DaySummary[] }[]) {
    map.set(row.resource_id, { kind: row.data_kind, days: row.days });
  }
  return map;
}

export async function getDaySlots(resourceId: string, date: string): Promise<Slot[]> {
  const { data, error } = await supabase
    .from("resource_slots")
    .select("start_time,end_time,status,data_kind")
    .eq("resource_id", resourceId)
    .eq("slot_date", date)
    .order("start_time");
  if (error) throw error;
  return (data ?? []).map((s) => ({
    start: String(s.start_time).slice(0, 5),
    end: String(s.end_time).slice(0, 5),
    status: s.status as SlotStatus,
    kind: s.data_kind as DataKind,
  }));
}
