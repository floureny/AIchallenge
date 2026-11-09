"use client";

import Link from "next/link";
import { useState } from "react";
import { ADMIN_SOURCE_LABEL, useAdminData } from "@/lib/admin/client";
import type { AdminSource, QualityReport } from "@/lib/admin/types";
import { ColumnChart, HBarChart } from "./charts";
import { AdminPage, Card, ErrorBox, Loading, selectCls, smallBtn, StatTile } from "./ui";

// 품질 점수 = 아래 10개 항목 중 채워진 항목 × 10점 (DB resources.quality, 0013)
const FIELDS: [string, string][] = [
  ["주소", "어디인지 알 수 없어요"],
  ["좌표", "지도·'내 주변' 검색에 안 나와요"],
  ["운영기관", "누가 운영하는지 알 수 없어요"],
  ["연락처", "문의할 곳이 없어요"],
  ["운영시간", "언제 쓸 수 있는지 알 수 없어요"],
  ["요금 (또는 무료 여부)", "비용을 알 수 없어요"],
  ["이용대상", "누가 쓸 수 있는지 알 수 없어요"],
  ["신청방법 (예약 주소 또는 신청 방법)", "신청할 길이 없어요"],
  ["설명", "AI 검색이 답할 근거가 없어요"],
  ["사진", "카드에 이미지가 없어요"],
];

// 화면 맨 위 설명란: 점수의 뜻·읽는 법·출처별로 점수가 다른 이유
function QualityGuide() {
  return (
    <details className="rounded-2xl border border-primary-100 bg-primary-50/40 p-4 text-sm text-gray-700 open:bg-white">
      <summary className="cursor-pointer font-semibold text-gray-900">ℹ️ 데이터 품질이란? (점수 계산·읽는 법)</summary>
      <div className="mt-3 grid gap-5 lg:grid-cols-2">
        <section>
          <h3 className="font-bold text-gray-900">무엇을 보나요</h3>
          <p className="mt-1">
            나눔터 자원마다 <b>주민에게 필요한 정보가 얼마나 채워져 있는지</b>를 점수로 봐요. 아래 10개 항목이 채워져 있으면 항목마다 10점, 100점 만점이에요. 비어 있는 자원을 찾아 보완하는 데 써요.
          </p>
          <table className="mt-2 w-full text-xs">
            <caption className="sr-only">품질 점수 항목</caption>
            <thead>
              <tr className="border-b border-gray-300 text-left text-gray-600">
                <th scope="col" className="py-1 font-semibold">
                  항목 (각 10점)
                </th>
                <th scope="col" className="py-1 font-semibold">
                  비어 있으면
                </th>
              </tr>
            </thead>
            <tbody>
              {FIELDS.map(([f, why]) => (
                <tr key={f} className="border-b border-gray-100">
                  <td className="py-1 pr-2 font-medium text-gray-900">{f}</td>
                  <td className="py-1 text-gray-600">{why}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>
        <section className="space-y-3">
          <div>
            <h3 className="font-bold text-gray-900">화면 읽는 법</h3>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>
                <b>지역별 평균</b> — 시·도 평균을 전국 평균(세로선)과 비교해요. 시·도를 누르면 시·군·구별로 봐요.
              </li>
              <li>
                <b>항목별 채움률</b> — 어떤 항목이 가장 많이 비어 있는지 봐요. 30% 미만은 빨간색이에요.
              </li>
              <li>
                <b>출처별 평균</b> — 공유누리·서울시·공공데이터·민간을 비교해요. 오른쪽 위에서 출처를 골라 좁혀 볼 수 있어요.
              </li>
              <li>
                <b>50% 미만 자원</b> — 누르면 자원·갱신 관리에서 해당 자원을 바로 고칠 수 있어요.
              </li>
            </ul>
          </div>
          <div>
            <h3 className="font-bold text-gray-900">공유누리 점수가 낮은 이유</h3>
            <p className="mt-1">
              정보가 원래 없어서가 아니라, 동기화가 공유누리 <b>목록 API</b>만 받아 와 이름·주소·좌표·예약 주소·사진만 저장하기 때문이에요. 요금·운영시간·이용대상·설명은 <b>상세 정보 API</b>에 있어요. AI 검색은 추천할 때 상세 정보를 그때그때 불러와 보완하지만, 나눔터 카드와 이 화면에는 빈칸으로 나와요.
            </p>
          </div>
          <p className="text-xs text-gray-500">점수는 자원 정보가 바뀔 때마다 DB에서 자동으로 다시 계산돼요.</p>
        </section>
      </div>
    </details>
  );
}

const FIELD_NOTE = "필수 항목 10개 기준 (자세한 설명은 아래 ℹ️)";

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
      <QualityGuide />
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
