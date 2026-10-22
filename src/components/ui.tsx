// 여러 화면에서 같이 쓰는 작은 UI 조각
import Link from "next/link";

export const inputCls =
  "w-full rounded-lg border border-gray-500 bg-white px-3 py-2 text-sm outline-none placeholder:text-gray-400 focus:border-primary-500 focus:ring-2 focus:ring-primary-100";

export function Fieldset({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="space-y-3">
      <legend className="mb-1 text-sm font-semibold text-primary-800">{title}</legend>
      {children}
    </fieldset>
  );
}

export function Field({
  label,
  required,
  hint,
  children,
}: {
  label: string;
  required?: boolean;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm font-medium text-gray-700">
        {label}
        {required && <span className="ml-0.5 text-danger-500">*</span>}
      </span>
      {children}
      {hint && <span className="mt-1 block text-xs text-gray-500">{hint}</span>}
    </label>
  );
}

// 메뉴 첫 화면 상단 (제목·설명·오른쪽 버튼)
export function PageHeader({
  title,
  badge,
  desc,
  action,
  children,
}: {
  title: string;
  badge?: string;
  desc: string;
  action?: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="border-b border-gray-200 bg-white px-4 py-6 md:px-6 md:py-8">
      <div className="mx-auto max-w-6xl">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">{title}</h1>
              {badge && <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-800">{badge}</span>}
            </div>
            <p className="mt-2 text-gray-600">{desc}</p>
          </div>
          {action}
        </div>
        {children}
      </div>
    </section>
  );
}

export function Breadcrumb({ items }: { items: { href?: string; label: string }[] }) {
  return (
    <nav aria-label="현재 위치" className="text-sm text-gray-500">
      {items.map((it, i) => (
        <span key={it.label}>
          {i > 0 && <span className="mx-1.5">›</span>}
          {it.href ? (
            <Link href={it.href} className="hover:text-primary-600 hover:underline">
              {it.label}
            </Link>
          ) : (
            <span className="text-gray-800">{it.label}</span>
          )}
        </span>
      ))}
    </nav>
  );
}

export function Pagination({ page, total, size, onChange }: { page: number; total: number; size: number; onChange: (p: number) => void }) {
  const last = Math.max(1, Math.ceil(total / size));
  if (last <= 1) return null;
  const start = Math.max(1, Math.min(page - 2, last - 4));
  const pages = Array.from({ length: Math.min(5, last) }, (_, i) => start + i);
  const btn = "grid h-9 min-w-9 place-items-center rounded-lg px-2 text-sm";
  return (
    <nav aria-label="페이지" className="mt-6 flex items-center justify-center gap-1">
      <button disabled={page === 1} onClick={() => onChange(page - 1)} className={`${btn} text-gray-600 hover:bg-gray-100 disabled:opacity-30`}>
        ‹ 이전
      </button>
      {pages.map((p) => (
        <button
          key={p}
          onClick={() => onChange(p)}
          aria-current={p === page ? "page" : undefined}
          className={`${btn} ${p === page ? "bg-primary-500 font-bold text-white" : "text-gray-700 hover:bg-gray-100"}`}
        >
          {p}
        </button>
      ))}
      <button disabled={page === last} onClick={() => onChange(page + 1)} className={`${btn} text-gray-600 hover:bg-gray-100 disabled:opacity-30`}>
        다음 ›
      </button>
    </nav>
  );
}

export const primaryBtn =
  "inline-flex items-center justify-center rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-60";
export const secondaryBtn =
  "inline-flex items-center justify-center rounded-lg border border-gray-400 bg-white px-4 py-2 text-sm text-gray-800 hover:bg-gray-50";
