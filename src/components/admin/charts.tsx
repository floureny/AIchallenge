"use client";

// 관리자 리포트 그래프 (dataviz 기본 팔레트: 계열 1 파랑 #2a78d6, 2 주황 #eb6834, 순차 파랑 단계)
// 막대 ≤24px·끝 4px 둥글게, 선 2px, 격자 1px 실선, 마우스를 올리면 값 표시
import { useMemo, useRef, useState } from "react";

const SERIES = ["#2a78d6", "#eb6834", "#1baf7a"];
const GRID = "#e6e8ea";
const SEQ = ["#cde2fb", "#b7d3f6", "#9ec5f4", "#86b6ef", "#6da7ec", "#5598e7", "#3987e5", "#2a78d6", "#256abf", "#1c5cab", "#184f95", "#104281", "#0d366b"];

const compact = (n: number) => (n >= 10000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(1).replace(/\.0$/, "")}K` : String(n));

// 위쪽 깔끔한 눈금
function niceMax(v: number) {
  if (v <= 0) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const n = v / p;
  return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10) * p;
}

function Tooltip({ x, y, children }: { x: string; y: number; children: React.ReactNode }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full whitespace-nowrap rounded-lg bg-gray-900 px-2.5 py-1.5 text-xs text-white shadow-lg"
      style={{ left: x, top: y }}
    >
      {children}
    </div>
  );
}

// ---------- 가로 막대 (순위·지역 비교) ----------

export function HBarChart({
  rows,
  max,
  unit = "",
  reference,
  onSelect,
  valueLabel = (v: number) => `${v.toLocaleString()}${unit}`,
}: {
  rows: { key: string; label: string; value: number; sub?: string; tone?: "alert" }[];
  max?: number;
  unit?: string;
  reference?: { value: number; label: string };
  onSelect?: (key: string) => void;
  valueLabel?: (v: number) => string;
}) {
  const top = max ?? niceMax(Math.max(...rows.map((r) => r.value), reference?.value ?? 0));
  if (!rows.length) return <p className="py-6 text-center text-sm text-gray-500">자료가 없어요.</p>;
  return (
    <div>
      {reference && (
        <p className="mb-1 flex items-center gap-1.5 text-xs text-gray-600">
          <span aria-hidden className="inline-block h-3 w-px bg-gray-700" />
          {reference.label}
        </p>
      )}
      <ul className="space-y-0">
        {rows.map((r) => {
          const inner = (
            <>
              <span className="w-36 shrink-0 truncate text-left text-sm text-gray-800 sm:w-40" title={r.label}>
                {r.label}
                {r.sub && <span className="ml-1 text-xs text-gray-500">{r.sub}</span>}
              </span>
              <span className="relative h-6 flex-1">
                <span
                  className="absolute left-0 top-1/2 h-3.5 -translate-y-1/2 rounded-r"
                  style={{ width: `${Math.max((r.value / top) * 100, r.value > 0 ? 0.8 : 0)}%`, background: r.tone === "alert" ? "#d03b3b" : SERIES[0] }}
                />
                {reference && (
                  <span aria-hidden className="absolute inset-y-0 w-px bg-gray-700" style={{ left: `${(reference.value / top) * 100}%` }} />
                )}
              </span>
              <span className="w-12 shrink-0 text-right text-sm tabular-nums text-gray-700">{valueLabel(r.value)}</span>
            </>
          );
          return (
            <li key={r.key}>
              {onSelect ? (
                <button onClick={() => onSelect(r.key)} className="flex w-full items-center gap-2 rounded-lg px-1 hover:bg-gray-50" title={`${r.label}: ${valueLabel(r.value)}`}>
                  {inner}
                </button>
              ) : (
                <div className="flex items-center gap-2 rounded-lg px-1 hover:bg-gray-50" title={`${r.label}: ${valueLabel(r.value)}`}>
                  {inner}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// ---------- 선 그래프 (날짜별 추이) ----------

export function LineChart({
  labels,
  series,
  height = 200,
}: {
  labels: string[]; // 날짜(YYYY-MM-DD)
  series: { key: string; label: string; values: number[] }[];
  height?: number;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = height;
  const pad = { l: 36, r: 12, t: 12, b: 24 };
  const top = niceMax(Math.max(1, ...series.flatMap((s) => s.values)));
  const x = (i: number) => pad.l + (i * (W - pad.l - pad.r)) / Math.max(labels.length - 1, 1);
  const y = (v: number) => pad.t + (1 - v / top) * (H - pad.t - pad.b);
  const ticks = [0, top / 2, top];
  const step = Math.ceil(labels.length / 6);

  const onMove = (e: React.MouseEvent) => {
    const box = ref.current?.getBoundingClientRect();
    if (!box) return;
    const px = ((e.clientX - box.left) / box.width) * W;
    const i = Math.round(((px - pad.l) / (W - pad.l - pad.r)) * (labels.length - 1));
    setHover(Math.min(Math.max(i, 0), labels.length - 1));
  };

  return (
    <div>
      {series.length > 1 && (
        <ul className="mb-2 flex flex-wrap gap-3 text-xs text-gray-700" aria-label="범례">
          {series.map((s, i) => (
            <li key={s.key} className="flex items-center gap-1.5">
              <span className="h-0.5 w-4 rounded" style={{ background: SERIES[i] }} />
              {s.label}
            </li>
          ))}
        </ul>
      )}
      <div ref={ref} className="relative" onMouseMove={onMove} onMouseLeave={() => setHover(null)}>
        <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img" aria-label={series.map((s) => s.label).join(", ") + " 날짜별 추이"}>
          {ticks.map((t) => (
            <g key={t}>
              <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke={GRID} strokeWidth={1} />
              <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#6d7882">
                {compact(t)}
              </text>
            </g>
          ))}
          {labels.map((l, i) =>
            i % step === 0 || i === labels.length - 1 ? (
              <text key={l} x={x(i)} y={H - 6} textAnchor="middle" fontSize={11} fill="#6d7882">
                {l.slice(5).replace("-", "/")}
              </text>
            ) : null,
          )}
          {series.map((s, si) => (
            <path
              key={s.key}
              d={s.values.map((v, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join("")}
              fill="none"
              stroke={SERIES[si]}
              strokeWidth={2}
              strokeLinejoin="round"
              strokeLinecap="round"
            />
          ))}
          {series.map((s, si) => (
            <circle key={s.key} cx={x(s.values.length - 1)} cy={y(s.values.at(-1) ?? 0)} r={4} fill={SERIES[si]} stroke="#fff" strokeWidth={2} />
          ))}
          {hover !== null && (
            <g>
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={H - pad.b} stroke="#8a949e" strokeWidth={1} />
              {series.map((s, si) => (
                <circle key={s.key} cx={x(hover)} cy={y(s.values[hover])} r={4} fill={SERIES[si]} stroke="#fff" strokeWidth={2} />
              ))}
            </g>
          )}
        </svg>
        {hover !== null && (
          <Tooltip x={`${(x(hover) / W) * 100}%`} y={pad.t + 4}>
            <p className="font-semibold">{labels[hover]}</p>
            {series.map((s, si) => (
              <p key={s.key} className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full" style={{ background: SERIES[si] }} />
                {s.label} {s.values[hover].toLocaleString()}
              </p>
            ))}
          </Tooltip>
        )}
      </div>
    </div>
  );
}

// ---------- 세로 막대 (점수 분포) ----------

export function ColumnChart({ bars, height = 150, unit = "건" }: { bars: { label: string; value: number }[]; height?: number; unit?: string }) {
  const [hover, setHover] = useState<number | null>(null);
  const top = niceMax(Math.max(1, ...bars.map((b) => b.value)));
  return (
    <div className="relative">
      <div className="flex items-end gap-1 border-b border-gray-300" style={{ height }}>
        {bars.map((b, i) => (
          <div
            key={b.label}
            className="relative flex h-full flex-1 items-end justify-center"
            onMouseEnter={() => setHover(i)}
            onMouseLeave={() => setHover(null)}
            title={`${b.label}: ${b.value.toLocaleString()}${unit}`}
          >
            <div
              className="w-full max-w-6 rounded-t"
              style={{ height: `${(b.value / top) * 100}%`, minHeight: b.value ? 2 : 0, background: hover === i ? "#1c5cab" : SERIES[0] }}
            />
            {hover === i && (
              <span className="absolute -top-1 -translate-y-full whitespace-nowrap rounded bg-gray-900 px-2 py-1 text-xs text-white">
                {b.label} · {b.value.toLocaleString()}
                {unit}
              </span>
            )}
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        {bars.map((b) => (
          <span key={b.label} className="flex-1 text-center text-[11px] text-gray-500">
            {b.label}
          </span>
        ))}
      </div>
    </div>
  );
}

// ---------- 히트맵 (지역 × 분류) ----------

export function Heatmap({
  rows,
  cols,
  value,
  rowLabel = "지역",
}: {
  rows: string[];
  cols: { key: string; label: string }[];
  value: (row: string, col: string) => number;
  rowLabel?: string;
}) {
  const max = useMemo(() => Math.max(1, ...rows.flatMap((r) => cols.map((c) => value(r, c.key)))), [rows, cols, value]);
  const color = (v: number) => (v === 0 ? "#f4f5f6" : SEQ[Math.min(SEQ.length - 1, Math.floor((v / max) * (SEQ.length - 1)))]);
  const ink = (v: number) => (v / max > 0.5 ? "#ffffff" : "#1e2124");
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-separate border-spacing-0.5 text-xs">
        <thead>
          <tr>
            <th scope="col" className="sticky left-0 bg-white px-2 py-1 text-left font-medium text-gray-600">
              {rowLabel}
            </th>
            {cols.map((c) => (
              <th key={c.key} scope="col" className="px-1 py-1 font-medium text-gray-600">
                {c.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r}>
              <th scope="row" className="sticky left-0 whitespace-nowrap bg-white px-2 py-1 text-left font-medium text-gray-800">
                {r}
              </th>
              {cols.map((c) => {
                const v = value(r, c.key);
                return (
                  <td
                    key={c.key}
                    title={`${r} · ${c.label}: ${v.toLocaleString()}`}
                    className="h-8 min-w-12 rounded text-center tabular-nums"
                    style={{ background: color(v), color: v ? ink(v) : "#8a949e" }}
                  >
                    {v ? v.toLocaleString() : "·"}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-2 flex items-center gap-2 text-[11px] text-gray-500" aria-hidden>
        적음
        <span className="flex">
          {SEQ.filter((_, i) => i % 2 === 0).map((c) => (
            <span key={c} className="h-2.5 w-5" style={{ background: c }} />
          ))}
        </span>
        많음 (최대 {max.toLocaleString()})
      </div>
    </div>
  );
}
