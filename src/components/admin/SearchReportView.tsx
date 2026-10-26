"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { ADMIN_SOURCE_LABEL, formatDateTime, useAdminData } from "@/lib/admin/client";
import type { SearchReport } from "@/lib/admin/types";
import { CATEGORIES, categoryOf } from "@/lib/categories";
import { Heatmap, HBarChart, LineChart } from "./charts";
import { AdminPage, Card, ErrorBox, Loading, Segmented, StatTile } from "./ui";

const PERIODS = [
  { value: "7", label: "7일" },
  { value: "30", label: "30일" },
  { value: "90", label: "90일" },
] as const;

export default function SearchReportView() {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const [heat, setHeat] = useState<"search" | "open" | "booking">("search");
  const { data: r, error, reload } = useAdminData<SearchReport>("admin_search_report", { p_days: Number(days) }, []);

  return (
    <AdminPage
      title="검색 수요 리포트"
      desc="주민이 무엇을 찾고, 무엇을 봤고, 무엇이 없었는지 보여 줘요. 개인을 알아볼 수 있는 정보는 기록하지 않아요."
      action={<Segmented label="기간" value={days} options={[...PERIODS]} onChange={setDays} />}
    >
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!r && !error && <Loading />}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatTile label="키워드 검색" value={r.totals.searches} unit="회" />
            <StatTile label="AI 질문" value={r.totals.ai} unit="회" />
            <StatTile label="결과 없음" value={r.totals.zero} unit="회" note={`전체의 ${Math.round((100 * r.totals.zero) / Math.max(r.totals.searches + r.totals.ai, 1))}%`} tone={r.totals.zero ? "warn" : "default"} />
            <StatTile label="자원 카드 열람" value={r.totals.opens} unit="회" />
            <StatTile label="예약 누리집 이동" value={r.totals.bookings} unit="회" note={`열람 대비 ${Math.round((100 * r.totals.bookings) / Math.max(r.totals.opens, 1))}%`} />
          </div>

          <Card title="날짜별 추이">
            <LineChart
              labels={r.daily.map((d) => d.day)}
              series={[
                { key: "searches", label: "검색 (키워드+AI)", values: r.daily.map((d) => d.searches) },
                { key: "zero", label: "결과 없음", values: r.daily.map((d) => d.zero) },
              ]}
            />
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="많이 찾은 검색어" desc="막대 = 검색 횟수 · 오른쪽 작은 글씨 = 결과 없음 비율">
              <HBarChart
                rows={r.top_queries.slice(0, 15).map((q) => ({ key: q.query, label: q.query, value: q.n, sub: q.zero_pct ? `없음 ${q.zero_pct}%` : undefined, tone: q.zero_pct >= 50 ? "alert" : undefined }))}
                valueLabel={(v) => `${v}회`}
              />
              <p className="mt-2 text-xs text-gray-500">빨간 막대는 절반 이상이 결과 없이 끝난 검색어예요.</p>
            </Card>

            <Card title="찾았지만 없던 검색" desc="결과 0건 · 새로 모아야 할 자원 후보 (🤖 = AI 질문)">
              {r.zero_queries.length === 0 ? (
                <p className="py-6 text-center text-sm text-gray-500">없어요.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-300 text-xs text-gray-600">
                      <th className="py-1.5 text-left font-medium">검색어</th>
                      <th className="w-28 text-left font-medium">많이 찾은 지역</th>
                      <th className="w-14 text-right font-medium">횟수</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.zero_queries.slice(0, 15).map((q) => (
                      <tr key={`${q.ai}-${q.query}`} className="border-b border-gray-100">
                        <td className="py-1.5 text-gray-900">
                          {q.ai && <span aria-label="AI 질문">🤖 </span>}
                          {q.query}
                        </td>
                        <td className="text-xs text-gray-600">{q.sido ?? "-"}</td>
                        <td className="text-right tabular-nums text-gray-700">{q.n}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>

          <Card
            title="지역 × 분류별 수요"
            desc={heat === "search" ? "키워드 검색 횟수 (분류를 고르지 않은 검색은 '전체')" : heat === "open" ? "자원 카드 열람 수 (열어 본 자원의 지역·분류)" : "예약 누리집으로 이동한 수"}
            action={
              <Segmented
                label="지표"
                value={heat}
                options={[
                  { value: "search", label: "검색" },
                  { value: "open", label: "열람" },
                  { value: "booking", label: "예약 이동" },
                ]}
                onChange={setHeat}
              />
            }
          >
            <RegionHeatmap report={r} metric={heat} />
          </Card>

          <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
            <Card title="많이 찾는 자원" desc="카드 열람 + 예약 이동 기준 상위 20">
              <div className="overflow-x-auto">
                <table className="w-full min-w-[520px] text-sm">
                  <thead>
                    <tr className="border-b border-gray-300 text-xs text-gray-600">
                      <th className="w-8 py-1.5 text-left font-medium">#</th>
                      <th className="text-left font-medium">자원</th>
                      <th className="w-16 text-right font-medium">열람</th>
                      <th className="w-20 text-right font-medium">예약 이동</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.top_resources.map((t, i) => (
                      <tr key={t.id} className="border-b border-gray-100">
                        <td className="py-1.5 text-xs text-gray-400">{i + 1}</td>
                        <td>
                          <Link href={`/admin/resources/${t.id}`} className="font-medium text-gray-900 hover:text-primary-600 hover:underline">
                            {t.name}
                          </Link>
                          <span className="block text-xs text-gray-500">
                            {categoryOf(t.category).label} · {[t.sido, t.sigungu].filter(Boolean).join(" ")} · {ADMIN_SOURCE_LABEL[t.source]}
                          </span>
                        </td>
                        <td className="text-right tabular-nums text-gray-700">{t.opens.toLocaleString()}</td>
                        <td className="text-right tabular-nums text-gray-700">{t.bookings.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </Card>

            <Card title="최근 AI 질문" desc="문장으로 물어본 내용 (결과 0 = 추천 못 함)">
              <ul className="space-y-2 text-sm">
                {r.ai_questions.map((q, i) => (
                  <li key={i} className="rounded-lg bg-gray-50 p-2">
                    <p className="text-gray-900">{q.query}</p>
                    <p className="mt-0.5 text-xs text-gray-500">
                      {formatDateTime(q.at)} · {q.result_count ? `추천 ${q.result_count}건` : <span className="font-semibold text-danger-700">추천 없음</span>}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}

function RegionHeatmap({ report: r, metric }: { report: SearchReport; metric: "search" | "open" | "booking" }) {
  const cols =
    metric === "search"
      ? [...CATEGORIES.map((c) => ({ key: c.value as string, label: c.label })), { key: "all", label: "전체" }]
      : CATEGORIES.map((c) => ({ key: c.value as string, label: c.label }));
  const cells = useMemo(() => {
    const m = new Map<string, number>();
    if (metric === "search") for (const x of r.search_by_region_category) m.set(`${x.sido}|${x.category}`, x.n);
    else for (const x of r.views_by_region_category) m.set(`${x.sido}|${x.category}`, metric === "open" ? x.opens : x.bookings);
    return m;
  }, [r, metric]);
  const totals = new Map<string, number>();
  for (const [k, v] of cells) totals.set(k.split("|")[0], (totals.get(k.split("|")[0]) ?? 0) + v);
  const rows = [...totals].sort((a, b) => b[1] - a[1]).map(([s]) => s);
  const value = useCallback((row: string, col: string) => cells.get(`${row}|${col}`) ?? 0, [cells]);
  return rows.length ? <Heatmap rows={rows} cols={cols} value={value} rowLabel="시·도" /> : <p className="py-6 text-center text-sm text-gray-500">자료가 없어요.</p>;
}
