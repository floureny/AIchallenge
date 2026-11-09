"use client";

import { DAYS, newRow, TIMES, type OpenHoursRow } from "@/lib/open-hours";
import { inputCls } from "../ui";

const MAX_ROWS = 3;

// 요일과 시간을 고르는 입력칸. 요일마다 시간이 다르면 시간대를 추가한다
export default function OpenHoursPicker({ value, onChange }: { value: OpenHoursRow[]; onChange: (rows: OpenHoursRow[]) => void }) {
  const update = (index: number, patch: Partial<OpenHoursRow>) => onChange(value.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  const usedElsewhere = (index: number) => new Set(value.flatMap((r, i) => (i === index ? [] : r.days)));

  return (
    <div role="group" aria-label="개방 시간" className="space-y-2">
      {value.map((row, index) => {
        const taken = usedElsewhere(index);
        return (
          <div key={index} className="space-y-2 rounded-lg border border-gray-200 p-3">
            <div className="flex flex-wrap gap-1.5">
              {DAYS.map((day, d) => {
                const on = row.days.includes(d);
                return (
                  <button
                    key={day}
                    type="button"
                    aria-pressed={on}
                    disabled={taken.has(d)}
                    onClick={() => update(index, { days: on ? row.days.filter((x) => x !== d) : [...row.days, d] })}
                    className={`h-9 w-9 rounded-full border text-sm disabled:cursor-not-allowed disabled:border-gray-100 disabled:bg-gray-100 disabled:text-gray-400 ${
                      on ? "border-primary-500 bg-primary-500 font-semibold text-white" : "border-gray-400 bg-white text-gray-800 hover:border-primary-500"
                    }`}
                  >
                    {day}
                  </button>
                );
              })}
            </div>
            <div className="flex items-center gap-2">
              <select aria-label="시작 시간" value={row.start} onChange={(e) => update(index, { start: e.target.value })} className={inputCls}>
                {TIMES.slice(0, -1).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              <span aria-hidden className="text-gray-500">~</span>
              <select aria-label="종료 시간" value={row.end} onChange={(e) => update(index, { end: e.target.value })} className={inputCls}>
                {TIMES.slice(1).map((t) => (
                  <option key={t}>{t}</option>
                ))}
              </select>
              {value.length > 1 && (
                <button type="button" onClick={() => onChange(value.filter((_, i) => i !== index))} className="shrink-0 rounded-lg px-2 py-2 text-sm text-gray-600 hover:bg-gray-100">
                  삭제
                </button>
              )}
            </div>
            {row.days.length > 0 && row.start >= row.end && <p className="text-xs text-danger-700">종료 시간은 시작 시간보다 늦어야 해요.</p>}
          </div>
        );
      })}
      {value.length < MAX_ROWS && (
        <button type="button" onClick={() => onChange([...value, newRow()])} className="text-sm font-medium text-primary-700 hover:underline">
          ＋ 다른 요일 시간대 추가
        </button>
      )}
    </div>
  );
}
