// 관리자 화면 공통 조각
import Link from "next/link";
import { APP_STATUS, LINK_STATE } from "@/lib/admin/client";
import type { ApplicationStatus, LinkState } from "@/lib/admin/types";

export function AdminPage({
  title,
  desc,
  action,
  crumbs,
  children,
}: {
  title: string;
  desc?: string;
  action?: React.ReactNode;
  crumbs?: { label: string; href?: string }[];
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          {crumbs && (
            <nav aria-label="위치" className="mb-1 flex flex-wrap items-center gap-1 text-xs text-gray-500">
              {crumbs.map((c, i) => (
                <span key={c.label} className="flex items-center gap-1">
                  {i > 0 && <span aria-hidden>›</span>}
                  {c.href ? (
                    <a href={c.href} className="hover:text-primary-700 hover:underline">
                      {c.label}
                    </a>
                  ) : (
                    <span>{c.label}</span>
                  )}
                </span>
              ))}
            </nav>
          )}
          <h1 className="text-xl font-bold text-gray-900 md:text-2xl">{title}</h1>
          {desc && <p className="mt-1 text-sm text-gray-600">{desc}</p>}
        </div>
        {action}
      </div>
      {children}
    </div>
  );
}

export function Card({ title, desc, action, children, className = "" }: { title?: string; desc?: string; action?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={`rounded-2xl border border-gray-200 bg-white p-4 md:p-5 ${className}`}>
      {(title || action) && (
        <div className="mb-3 flex flex-wrap items-start justify-between gap-2">
          <div>
            {title && <h2 className="font-bold text-gray-900">{title}</h2>}
            {desc && <p className="mt-0.5 text-xs text-gray-500">{desc}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

// 숫자 하나가 주인공인 칸
export function StatTile({
  label,
  value,
  unit,
  note,
  href,
  tone = "default",
}: {
  label: string;
  value: number | string | null | undefined;
  unit?: string;
  note?: string;
  href?: string;
  tone?: "default" | "alert" | "warn" | "good";
}) {
  const toneCls = { default: "border-gray-200", alert: "border-danger-200 bg-danger-50/40", warn: "border-amber-200 bg-amber-50/50", good: "border-success-100" }[tone];
  const body = (
    <>
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-bold text-gray-900 tabular-nums">
        {value == null ? <span className="text-gray-300">…</span> : typeof value === "number" ? value.toLocaleString() : value}
        {unit && value != null && <span className="ml-0.5 text-base font-semibold text-gray-600">{unit}</span>}
      </p>
      {note && <p className="mt-0.5 text-xs text-gray-500">{note}</p>}
    </>
  );
  const cls = `block rounded-2xl border bg-white p-4 ${toneCls}`;
  return href ? (
    <Link href={href} className={`${cls} transition hover:border-primary-300 hover:shadow-sm`}>
      {body}
    </Link>
  ) : (
    <div className={cls}>{body}</div>
  );
}

export function AppStatusBadge({ status }: { status: ApplicationStatus }) {
  const b = APP_STATUS[status];
  return <span className={`inline-block shrink-0 rounded px-2 py-0.5 text-xs font-semibold ${b.cls}`}>{b.label}</span>;
}

export function LinkBadge({ state }: { state: LinkState }) {
  const s = LINK_STATE[state];
  return (
    <span className={`inline-flex shrink-0 items-center gap-1 text-xs font-medium ${s.cls}`}>
      <span aria-hidden className="font-bold">{s.icon}</span>
      {s.label}
    </span>
  );
}

// 품질 점수: 막대(같은 파랑 계열 트랙) + 숫자
export function QualityMeter({ score, compact }: { score: number; compact?: boolean }) {
  const fill = score >= 70 ? "#2a78d6" : score >= 50 ? "#86b6ef" : "#d03b3b";
  return (
    <span className="inline-flex items-center gap-1.5" title={`품질 ${score}점`}>
      <span className={`relative h-1.5 overflow-hidden rounded-full bg-[#cde2fb] ${compact ? "w-10" : "w-16"}`}>
        <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${score}%`, background: fill }} />
      </span>
      <span className={`tabular-nums text-xs ${score < 50 ? "font-semibold text-danger-700" : "text-gray-700"}`}>{score}%</span>
    </span>
  );
}

export function StaleBadge() {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
      <span aria-hidden>⏰</span>갱신 필요
    </span>
  );
}

export function Loading({ text = "불러오는 중…" }: { text?: string }) {
  return <p className="py-10 text-center text-sm text-gray-400">{text}</p>;
}

export function ErrorBox({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">
      <span>{message}</span>
      {onRetry && (
        <button onClick={onRetry} className="shrink-0 rounded border border-danger-200 bg-white px-2 py-1 text-xs hover:bg-danger-50">
          다시 시도
        </button>
      )}
    </div>
  );
}

export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-10 text-center text-sm text-gray-500">{children}</p>;
}

export function Segmented<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1 rounded-xl bg-gray-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-lg px-3 py-1.5 text-sm ${value === o.value ? "bg-white font-semibold text-gray-900 shadow-sm" : "text-gray-600 hover:text-gray-900"}`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export const selectCls = "rounded-lg border border-gray-400 bg-white px-2.5 py-1.5 text-sm";
export const smallBtn = "inline-flex items-center justify-center rounded-lg border border-gray-400 bg-white px-3 py-1.5 text-sm text-gray-800 hover:bg-gray-50 disabled:opacity-50";
export const dangerBtn = "inline-flex items-center justify-center rounded-lg bg-danger-600 px-3 py-1.5 text-sm font-semibold text-white hover:bg-danger-700 disabled:opacity-50";
