"use client";

import Link from "next/link";
import { useState } from "react";
import { ADMIN_SOURCE_LABEL, useAdminData } from "@/lib/admin/client";
import type { AdminSource, QualityReport } from "@/lib/admin/types";
import { ColumnChart, HBarChart } from "./charts";
import { AdminPage, Card, ErrorBox, Loading, selectCls, smallBtn, StatTile } from "./ui";

const FIELD_NOTE = "필수 항목 10개: 주소, 좌표, 운영기관, 연락처, 운영시간, 요금, 이용대상, 신청방법(예약 주소 또는 신청 방법), 설명, 사진";

export default function QualityView() {
  const [sido, setSido] = useState<string | null>(null);
  const [source, setSource] = useState<AdminSource | "">("");
  const { data: q, error, reload } = useAdminData<QualityReport>("admin_quality_report", { p_sido: sido, p_source: source || null }, []);
  const low = q ? q.histogram.filter((h) => h.score < 50).reduce((t, h) => t + h.n, 0) : 0;

  return (
    <AdminPage
      title="데이터 품질"
      desc={`자원마다 필수 항목이 얼마나 채워졌는지 %로 보여 주고, 지자체별 평균을 전국 평균과 비교해요. ${FIELD_NOTE}.`}
      action={
        <select aria-label="출처" value={source} onChange={(e) => setSource(e.target.value as AdminSource | "")} className={selectCls}>
          <option value="">전체 출처</option>
          {Object.entries(ADMIN_SOURCE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
      }
    >
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!q && !error && <Loading />}
      {q && (
        <>
          <nav aria-label="범위" className="flex items-center gap-2 text-sm">
            <button onClick={() => setSido(null)} className={sido ? "text-primary-600 hover:underline" : "font-semibold text-gray-900"}>
              전국
            </button>
            {sido && (
              <>
                <span className="text-gray-400">›</span>
                <span className="font-semibold text-gray-900">{sido}</span>
              </>
            )}
          </nav>

          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="전국 평균" value={q.national.avg} unit="%" note={`${q.national.n.toLocaleString()}개 자원`} />
            <StatTile
              label={sido ? `${sido} 평균` : "선택 범위 평균"}
              value={q.scope.avg}
              unit="%"
              note={sido ? `전국보다 ${q.scope.avg >= q.national.avg ? "+" : ""}${(q.scope.avg - q.national.avg).toFixed(1)}%p` : `${q.scope.n.toLocaleString()}개 자원`}
              tone={q.scope.avg < q.national.avg ? "warn" : "good"}
            />
            <StatTile label="50% 미만 자원" value={low} unit="개" note={`범위의 ${Math.round((100 * low) / Math.max(q.scope.n, 1))}%`} href="/admin/resources?flag=lowq" tone={low ? "alert" : "default"} />
            <StatTile label="가장 비어 있는 항목" value={[...q.fields].sort((a, b) => a.filled_pct - b.filled_pct)[0]?.field ?? "-"} note={`채움 ${[...q.fields].sort((a, b) => a.filled_pct - b.filled_pct)[0]?.filled_pct ?? 0}%`} />
          </div>

          <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
            <Card title={sido ? `${sido} 시·군·구별 평균` : "시·도별 평균 품질"} desc={sido ? "세로선 = 전국 평균" : "세로선 = 전국 평균 · 지역을 누르면 시·군·구별로 봐요"}>
              <HBarChart
                rows={q.regions.map((r) => ({ key: r.region, label: r.region, value: r.avg, sub: `${r.n.toLocaleString()}개`, tone: r.avg < q.national.avg - 10 ? "alert" : undefined }))}
                max={100}
                valueLabel={(v) => `${v}%`}
                reference={{ value: q.national.avg, label: `전국 평균 ${q.national.avg}%` }}
                onSelect={sido ? undefined : (key) => setSido(key)}
              />
              <p className="mt-2 text-xs text-gray-500">빨간 막대는 전국 평균보다 10%p 넘게 낮은 지역이에요.</p>
            </Card>

            <div className="space-y-4">
              <Card title="항목별 채움률" desc="범위 안 자원 중 그 항목이 채워진 비율">
                <HBarChart rows={q.fields.map((f) => ({ key: f.field, label: f.field, value: f.filled_pct, tone: f.filled_pct < 30 ? "alert" : undefined }))} max={100} valueLabel={(v) => `${v}%`} />
              </Card>
              <Card title="출처별 평균">
                <ul className="space-y-1.5 text-sm">
                  {q.by_source.map((s) => (
                    <li key={s.source} className="flex justify-between">
                      <span className="text-gray-800">{ADMIN_SOURCE_LABEL[s.source] ?? s.source}</span>
                      <span className="tabular-nums text-gray-700">
                        {s.avg}% <span className="text-xs text-gray-500">({s.n.toLocaleString()})</span>
                      </span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </div>

          <Card title="점수 분포" desc="자원 수 · 점수는 10점 단위">
            <ColumnChart
              bars={Array.from({ length: 11 }, (_, i) => i * 10).map((score) => ({ label: `${score}`, value: q.histogram.find((h) => h.score === score)?.n ?? 0 }))}
              unit="개"
            />
            <div className="mt-3 text-right">
              <Link href="/admin/resources?flag=lowq" className={smallBtn}>
                품질 낮은 자원 고치러 가기 →
              </Link>
            </div>
          </Card>
        </>
      )}
    </AdminPage>
  );
}
