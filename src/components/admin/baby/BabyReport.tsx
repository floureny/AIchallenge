"use client";

// 물품 대여 리포트(분류별): 찾았지만 없었던 수요(부족 품목) · 현장 작업 실적(공공일자리) · 많이 쓰인 물품 · 공유누리 내보내기
import { useState } from "react";
import { adminCall, useAdminData } from "@/lib/admin/client";
import { WORK_TASK } from "@/lib/baby";
import { kstToday } from "@/lib/slots";
import { HBarChart, LineChart } from "../charts";
import { AdminPage, Card, ErrorBox, Loading, Segmented, smallBtn, StatTile } from "../ui";
import GoodsSubFilter, { subLabel, useGoodsSub } from "./GoodsSubFilter";

type Report = {
  demand: { item: string; category: string; area: string; total: number; unmet: number; not_held: number }[];
  demand_questions: { question: string; matched: boolean; available: number | null; at: string; category: string }[];
  work: { worker: string; task: string; n: number }[];
  work_daily: { day: string; n: number }[];
  donations: { total: number; passed: number; rejected: number; in_progress: number };
  top_assets: { asset_no: string; item: string; category: string; depot: string; rental_count: number; donated: boolean }[];
};

const TASKS = ["receive", "inspect", "sanitize", "return_check", "handover"];

async function downloadXlsx(rows: Record<string, unknown>[], sheet: string, file: string) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows), sheet);
  XLSX.writeFile(wb, file, { compression: true });
}

export default function BabyReport() {
  const [days, setDays] = useState<"7" | "30" | "90">("30");
  const { data: raw, error, reload } = useAdminData<Report>("admin_baby_report", { p_days: Number(days) }, []);
  const [sub, setSub] = useGoodsSub();
  // 소분류로 거른다 (현장 작업 실적은 분류와 무관하게 전체)
  const r = raw && sub
    ? { ...raw, demand: raw.demand.filter((d) => d.category === sub), demand_questions: raw.demand_questions.filter((q) => q.category === sub), top_assets: raw.top_assets.filter((a) => a.category === sub) }
    : raw;
  const [exporting, setExporting] = useState(false);

  const workers = r ? [...new Set(r.work.map((w) => w.worker))].sort() : [];
  const cell = (w: string, t: string) => r?.work.find((x) => x.worker === w && x.task === t)?.n ?? 0;
  const topGap = r?.demand.filter((d) => d.unmet > 0)[0];

  // 일별 작업 건수 (빈 날은 0)
  const daily = (() => {
    if (!r) return [];
    const map = new Map(r.work_daily.map((d) => [d.day, d.n]));
    return Array.from({ length: Number(days) }, (_, i) => {
      const day = kstToday(-(Number(days) - 1 - i));
      return { day, n: map.get(day) ?? 0 };
    });
  })();

  return (
    <AdminPage
      crumbs={[{ label: "모음터", href: "/admin/gather" }, { label: "물품", href: "/admin/gather?mid=goods" }]}
      title={sub ? `물품 수요·실적 리포트 · ${subLabel(sub)}` : "물품 수요·실적 리포트"}
      desc="AI 검색·나눔터에서 찾았지만 없었던 품목은 구입·배치·기탁 안내의 근거가 되고, 현장 작업 기록은 공공일자리 실적 보고로 내보낼 수 있어요."
      action={<Segmented label="기간" value={days} options={[{ value: "7", label: "7일" }, { value: "30", label: "30일" }, { value: "90", label: "90일" }]} onChange={setDays} />}
    >
      <GoodsSubFilter value={sub} onChange={setSub} />
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!r && !error && <Loading />}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="기부 신청" value={r.donations.total} unit="건" note={`진행 중 ${r.donations.in_progress}`} />
            <StatTile label="대여 물품 편입" value={r.donations.passed} unit="건" tone="good" />
            <StatTile label="불합격" value={r.donations.rejected} unit="건" />
            <StatTile label="찾았지만 없음" value={r.demand.reduce((t, d) => t + d.unmet, 0)} unit="회" tone="warn" />
          </div>

          {topGap && (
            <p className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
              <b>요약</b> · 최근 {days}일 동안 <b>{topGap.area} {topGap.item}</b>을(를) {topGap.total}번 찾았지만 {topGap.not_held === topGap.total ? "보유 물품이 없어" : "빌릴 수 있는 물품이 없어"} {topGap.unmet}번 빈손으로 돌아갔어요. 구입·거점 간 재배치나 기탁 안내(위탁기관 명의)를 검토해 보세요.
            </p>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="찾았지만 없었던 품목" desc="막대 = 빈손으로 끝난 검색 수 · 빨강 = 보유 물품 자체가 없음">
              <HBarChart
                rows={r.demand
                  .filter((d) => d.unmet > 0)
                  .map((d) => ({ key: `${d.item}|${d.area}`, label: d.item, sub: d.area, value: d.unmet, tone: d.not_held > 0 ? "alert" : undefined }))}
                valueLabel={(v) => `${v}회`}
              />
            </Card>
            <Card title="최근 빈손 검색" desc="개인 식별 정보 없이 질문만 기록해요">
              <ul className="space-y-1.5 text-sm">
                {r.demand_questions.map((q, i) => (
                  <li key={i} className="flex items-start justify-between gap-2 rounded-lg bg-gray-50 px-2.5 py-1.5">
                    <span className="text-gray-900">{q.question}</span>
                    <span className="shrink-0 text-xs text-gray-500">{q.matched ? "재고 없음(0)" : "보유 없음"}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </div>

          <Card
            title="현장 작업 실적"
            desc="공공일자리 참여자(작업자)별 처리 건수 — 실적 보고서로 내보낼 수 있어요"
            action={
              <button
                onClick={() =>
                  downloadXlsx(
                    workers.map((w) => ({ 작업자: w, ...Object.fromEntries(TASKS.map((t) => [WORK_TASK[t], cell(w, t)])), 합계: TASKS.reduce((s, t) => s + cell(w, t), 0) })),
                    "작업실적",
                    `물품대여_작업실적_${days}일.xlsx`,
                  )
                }
                className={smallBtn}
              >
                ⬇ 실적 엑셀
              </button>
            }
          >
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-sm">
                <thead>
                  <tr className="border-b-2 border-gray-800 text-gray-700">
                    <th className="py-2 text-left">작업자</th>
                    {TASKS.map((t) => (
                      <th key={t} className="text-right">
                        {WORK_TASK[t]}
                      </th>
                    ))}
                    <th className="text-right">합계</th>
                  </tr>
                </thead>
                <tbody>
                  {workers.map((w) => (
                    <tr key={w} className="border-b border-gray-100">
                      <td className="py-1.5 font-medium">{w}</td>
                      {TASKS.map((t) => (
                        <td key={t} className="text-right tabular-nums">
                          {cell(w, t) || "·"}
                        </td>
                      ))}
                      <td className="text-right font-bold tabular-nums">{TASKS.reduce((s, t) => s + cell(w, t), 0)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="mt-4">
              <LineChart labels={daily.map((d) => d.day)} series={[{ key: "n", label: "일별 작업 건수", values: daily.map((d) => d.n) }]} height={160} />
            </div>
          </Card>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="많이 쓰인 물품" desc="♥ = 주민 기부 물품">
              <ol className="space-y-1.5 text-sm">
                {r.top_assets.map((a, i) => (
                  <li key={a.asset_no} className="flex justify-between gap-2">
                    <span>
                      <span className="mr-1.5 text-xs text-gray-400">{i + 1}</span>
                      {a.donated && "♥ "}
                      {a.item} <span className="font-mono text-xs text-gray-500">{a.asset_no}</span>
                    </span>
                    <b className="tabular-nums">{a.rental_count}가정</b>
                  </li>
                ))}
              </ol>
            </Card>
            <Card title="공유누리 등록용 내보내기" desc="지자체 소유 물품을 '거점 × 품목' 한 줄로 (예: ○○점 유모차 2/3 대여 가능)">
              <p className="text-sm text-gray-700">공유누리 물품 등록 양식에 맞춘 엑셀이에요. 정식 구축 때는 API 연계를 검토해요.</p>
              <button
                disabled={exporting}
                onClick={async () => {
                  setExporting(true);
                  try {
                    const rows = await adminCall<Record<string, unknown>[]>("admin_baby_export");
                    await downloadXlsx(rows, "공유누리등록", `공유누리_물품대여${sub ? `_${subLabel(sub)}` : ""}_${new Date().toISOString().slice(0, 10)}.xlsx`);
                  } finally {
                    setExporting(false);
                  }
                }}
                className="mt-3 w-full rounded-lg bg-primary-500 py-2.5 font-semibold text-white hover:bg-primary-600 disabled:opacity-50"
              >
                {exporting ? "만드는 중…" : "⬇ 공유누리 등록 엑셀"}
              </button>
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}
