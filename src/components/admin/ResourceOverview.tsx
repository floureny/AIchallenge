"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { CATEGORIES, categoryOf, SOURCE_LABEL } from "@/lib/categories";
import { getRecentResources, getResourceStats, type ResourceStats } from "@/lib/stats";
import { Card } from "./ui";

// 예전 홈 화면 아래에 있던 공유자원 현황 (출처별 수·분류별 수·최근 등록)
// 검색어 순위·결과 없던 검색은 대시보드의 '검색 상위 키워드'·'찾았지만 없던 검색'이 맡는다
export default function ResourceOverview() {
  const [stats, setStats] = useState<ResourceStats | null>(null);
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof getRecentResources>> | null>(null);

  useEffect(() => {
    getResourceStats().then(setStats).catch(() => {});
    getRecentResources().then(setRecent);
  }, []);

  return (
    <>
      <section>
        <h2 className="mb-3 text-lg font-bold text-gray-900">공유자원 현황</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
          <SourceTile label="전체 공유자원" value={stats?.total} emphasis />
          <SourceTile label={SOURCE_LABEL.eshare} value={stats?.bySource.eshare} note="공공기관·지자체 시설·물품" />
          <SourceTile label={SOURCE_LABEL.seoul} value={stats?.bySource.seoul} note="접수 상태 포함" />
          <SourceTile label={SOURCE_LABEL.opendata} value={stats?.bySource.opendata} note="공공데이터포털 개방 자료" />
          <SourceTile label={SOURCE_LABEL.private} value={stats?.bySource.private} note="모음터 승인 자원" />
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card title="분류별 자원" desc="누르면 나눔터에서 해당 분류를 보여 줘요">
          <CategoryBars stats={stats} />
        </Card>

        <Card title="최근 등록된 자원" desc="공공데이터·민간">
          {recent === null ? (
            <Skeleton rows={3} />
          ) : (
            <ul className="space-y-2">
              {recent.map((r) => (
                <li key={r.id} className="rounded-lg border border-gray-100 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500">
                    <span className="h-2 w-2 rounded-full" style={{ background: categoryOf(r.category).color }} />
                    {categoryOf(r.category).label} · {SOURCE_LABEL[r.source]}
                  </div>
                  <p className="mt-1 truncate font-medium text-gray-900">{r.name}</p>
                  <p className="truncate text-xs text-gray-500">{[r.sido, r.sigungu].filter(Boolean).join(" ") || r.address}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </>
  );
}

function SourceTile({ label, value, note, emphasis }: { label: string; value?: number; note?: string; emphasis?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${emphasis ? "border-primary-200 bg-primary-50" : "border-gray-200 bg-white"}`}>
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 md:text-3xl">
        {value === undefined ? <span className="text-gray-300">—</span> : value.toLocaleString()}
        <span className="ml-0.5 text-base font-medium text-gray-500">건</span>
      </p>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  );
}

function CategoryBars({ stats }: { stats: ResourceStats | null }) {
  if (!stats) return <Skeleton rows={7} />;
  const rows = CATEGORIES.filter((c) => (stats.byCategory[c.value] ?? 0) > 0).sort(
    (a, b) => (stats.byCategory[b.value] ?? 0) - (stats.byCategory[a.value] ?? 0),
  );
  const max = Math.max(...rows.map((c) => stats.byCategory[c.value] ?? 0));

  return (
    <ul className="space-y-2.5">
      {rows.map((c) => {
        const n = stats.byCategory[c.value] ?? 0;
        return (
          <li key={c.value}>
            <Link
              href={`/share?category=${c.value}`}
              title={`${c.label} ${n.toLocaleString()}건`}
              className="group grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 rounded-md py-0.5 hover:bg-gray-50"
            >
              <span className="flex items-center gap-1.5 text-sm text-gray-700">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                {c.label}
              </span>
              <span className="h-3 rounded-r bg-gray-100">
                <span
                  className="block h-3 rounded-r bg-primary-500 transition group-hover:bg-primary-600"
                  style={{ width: `${Math.max((n / max) * 100, 1)}%` }}
                />
              </span>
              <span className="text-right text-sm tabular-nums text-gray-700">{n.toLocaleString()}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-gray-100" />
      ))}
    </div>
  );
}
