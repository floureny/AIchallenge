"use client";

// 모음터 통합 접수함: 기관 자원 등록 · 육아용품 기부 · 개인 물품을 한 목록에서 분류·단계별로 본다.
// 처리할 건(진행 중)은 오래된 순으로 먼저. 줄을 누르면 접수 경로에 맞는 상세·처리 화면으로 간다.
import Link from "next/link";
import { useState } from "react";
import { formatDay, useAdminData } from "@/lib/admin/client";
import { detailHref, GATHER_GROUPS, groupOf, itemLabel, KIND_LABEL, STEP_TABS, stepBadge, type GatherRow, type GatherSummary } from "@/lib/admin/gather";
import { inputCls, Pagination } from "../../ui";
import { AdminPage, Card, Empty, ErrorBox, Loading, Segmented } from "../ui";

const SIZE = 20;

// 시연용 가상 데이터 표시 (시연 후 private.purge_demo_data()로 일괄 삭제)
export function DemoBadge() {
  return (
    <span className="ml-1.5 rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700" title="시연용 가상 데이터">
      🧪 시연
    </span>
  );
}

function initial(key: string) {
  return new URLSearchParams(window.location.search).get(key) ?? "";
}

export default function GatherInbox() {
  const [group, setGroup] = useState(() => initial("group"));
  const [kind] = useState(() => initial("kind")); // 예전 주소(기부 접수함 등)에서 넘어온 경우
  const [step, setStep] = useState(() => initial("step"));
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);

  const summary = useAdminData<GatherSummary>("admin_gather_summary", { p_group: group || null }, []);
  const { data, error, loading, reload } = useAdminData<GatherRow[]>(
    "admin_gather_inbox",
    { p_group: group || null, p_kind: kind || null, p_step: step || null, p_q: query || null, p_page: page, p_size: SIZE },
    [],
  );
  const total = data?.[0]?.total ?? 0;
  const s = summary.data;
  const tabCount = (v: string) =>
    !s ? null : v === "" ? s.total : v === "stale" ? s.stale : v === "rejected" ? s.rejected : v === "expired" ? s.expired : (s.by_step[v] ?? 0);

  return (
    <AdminPage
      title="모음터 접수함"
      desc="개인 물품·육아용품 기부·기관 자원 등록을 한곳에서 처리해요. 단계는 주민 화면과 같은 신청 → 접수 → 검수 → 승인 → 등록·표출이에요."
    >
      {/* 분류: 모음터 등록 화면과 같은 분류 */}
      <div role="radiogroup" aria-label="분류" className="flex flex-wrap gap-2">
        {[{ value: "", label: "전체 품목", icon: "🗂️" }, ...GATHER_GROUPS].map((g) => {
          const n = g.value === "" ? Object.values(s?.by_group ?? {}).reduce((a, b) => a + b, 0) : (s?.by_group[g.value] ?? 0);
          const on = group === g.value;
          return (
            <button
              key={g.value}
              role="radio"
              aria-checked={on}
              onClick={() => {
                setGroup(g.value);
                setPage(1);
              }}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm ${
                on ? "border-primary-500 bg-primary-50 font-semibold text-primary-800" : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
              }`}
            >
              <span aria-hidden>{g.icon}</span>
              {g.label}
              {s && n > 0 && <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800" title="처리할 건">{n}</span>}
            </button>
          );
        })}
      </div>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="단계"
            value={step}
            options={STEP_TABS.map((t) => {
              const n = tabCount(t.value);
              return { value: t.value, label: n === null ? t.label : `${t.label} ${n}` };
            })}
            onChange={(v) => {
              setStep(v);
              setPage(1);
            }}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(q.trim());
              setPage(1);
            }}
            className="flex w-full gap-2 sm:w-auto"
          >
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="품목·신청자·접수번호" className={`${inputCls} sm:w-56`} aria-label="접수 검색" />
            <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">검색</button>
          </form>
        </div>

        {kind && (
          <p className="mt-3 text-sm text-gray-600">
            접수 경로: <b>{KIND_LABEL[kind as keyof typeof KIND_LABEL] ?? kind}</b>만 보는 중 ·{" "}
            <Link href="/admin/gather" className="text-primary-700 hover:underline">
              전체 보기
            </Link>
          </p>
        )}
        <p className="mt-3 text-sm text-gray-600">
          총 <b className="text-gray-900">{total.toLocaleString()}</b>건
        </p>
        {(error || summary.error) && <ErrorBox message={error ?? summary.error ?? ""} onRetry={() => (reload(), summary.reload())} />}
        {loading && !data && <Loading />}
        {data && data.length === 0 && <Empty>조건에 맞는 접수가 없어요.</Empty>}
        {data && data.length > 0 && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <caption className="sr-only">모음터 접수 목록</caption>
              <thead>
                <tr className="border-y-2 border-gray-800 text-gray-700">
                  <th scope="col" className="w-20 py-2.5 font-semibold">단계</th>
                  <th scope="col" className="text-left font-semibold">품목 · 접수 경로</th>
                  <th scope="col" className="w-36 font-semibold">분류</th>
                  <th scope="col" className="w-32 font-semibold">신청자</th>
                  <th scope="col" className="w-40 font-semibold">거점 · 지역</th>
                  <th scope="col" className="w-24 font-semibold">접수일</th>
                  <th scope="col" className="w-28 font-semibold">마지막 처리</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => {
                  const b = stepBadge(r);
                  return (
                    <tr key={`${r.kind}-${r.id}`} className={`border-b border-gray-200 hover:bg-gray-50 ${r.stale ? "bg-danger-50/40" : ""}`}>
                      <td className="py-3 text-center">
                        <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${b.cls}`}>{b.label}</span>
                      </td>
                      <td>
                        <Link href={detailHref(r)} className="font-medium text-gray-900 hover:text-primary-600 hover:underline">
                          {r.title}
                        </Link>
                        <span className="block text-xs text-gray-500">
                          {KIND_LABEL[r.kind]} · <span className="font-mono">{r.receipt_no}</span>
                          {r.is_demo && <DemoBadge />}
                        </span>
                      </td>
                      <td className="text-center text-gray-700">
                        <span aria-hidden>{groupOf(r.grp).icon}</span> {itemLabel(r)}
                      </td>
                      <td className="truncate text-center text-gray-600">{r.who}</td>
                      <td className="truncate text-center text-gray-600">{r.place ?? "-"}</td>
                      <td className="text-center text-gray-600">{formatDay(r.created_at)}</td>
                      <td className="text-center">
                        {r.stale ? (
                          <span className="font-semibold text-danger-700">⚠ {r.idle_days}일째 방치</span>
                        ) : (
                          <span className="text-gray-600">{r.idle_days === 0 ? "오늘" : `${r.idle_days}일 전`}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} size={SIZE} onChange={setPage} />
      </Card>
    </AdminPage>
  );
}
