// 기관 등록 개방 시간: 요일·시간 선택값 ↔ DB에 저장할 글 (submissions.open_hours는 글 그대로 저장한다)
export const DAYS = ["월", "화", "수", "목", "금", "토", "일"];

// 00:00 ~ 24:00, 30분 단위
export const TIMES = Array.from({ length: 49 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, "0")}:${i % 2 ? "30" : "00"}`);

export type OpenHoursRow = { days: number[]; start: string; end: string };
export const newRow = (): OpenHoursRow => ({ days: [], start: "09:00", end: "18:00" });

// 3일 이상 이어지면 '월~금', 아니면 '토·일'
function daysLabel(days: number[]) {
  if (days.length === 7) return "매일";
  const sorted = [...days].sort((a, b) => a - b);
  const runs: number[][] = [];
  for (const d of sorted) {
    const run = runs.at(-1);
    if (run && run.at(-1) === d - 1) run.push(d);
    else runs.push([d]);
  }
  return runs
    .map((run) => (run.length >= 3 ? `${DAYS[run[0]]}~${DAYS[run.at(-1)!]}` : run.map((d) => DAYS[d]).join("·")))
    .join("·");
}

export const formatOpenHours = (rows: OpenHoursRow[]) =>
  rows
    .filter((r) => r.days.length > 0)
    .map((r) => `${daysLabel(r.days)} ${r.start}~${r.end}`)
    .join(", ");

export const hasInvalidTime = (rows: OpenHoursRow[]) => rows.some((r) => r.days.length > 0 && r.start >= r.end);
