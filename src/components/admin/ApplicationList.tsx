"use client";

import Link from "next/link";
import { useState } from "react";
import { formatDay, useAdminData } from "@/lib/admin/client";
import type { ApplicationRow, ApplicationStatus } from "@/lib/admin/types";
import { inputCls, Pagination } from "../ui";
import { AdminPage, AppStatusBadge, Card, Empty, ErrorBox, Loading, Segmented } from "./ui";

const TABS: { value: ApplicationStatus | "all" | "stale"; label: string }[] = [
  { value: "all", label: "전체" },
  { value: "stale", label: "⚠ 방치" },
  { value: "submitted", label: "신청" },
  { value: "reviewing", label: "검토중" },
  { value: "approved", label: "승인" },
  { value: "published", label: "등록완료" },
  { value: "rejected", label: "반려" },
];
const SIZE = 20;

// 모음터 신청 목록: 처리 대기(신청·검토중)를 오래된 순으로 먼저
export default function ApplicationList() {
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>(() => {
    const p = new URLSearchParams(window.location.search);
    return p.get("stale") ? "stale" : ((p.get("status") as ApplicationStatus) ?? "all");
  });
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useAdminData<ApplicationRow[]>(
    "admin_list_applications",
    {
      p_status: tab === "all" || tab === "stale" ? null : tab,
      p_stale_only: tab === "stale",
      p_q: query || null,
      p_page: page,
      p_size: SIZE,
    },
    [],
  );
  const total = data?.[0]?.total ?? 0;

  return (
    <AdminPage title="모음터 신청" desc="민간 자원 등록 신청을 검토 → 승인 → 등록(나눔터 표출)해요. 반려할 때는 사유를 꼭 남겨요.">
      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="신청 상태"
            value={tab}
            options={TABS}
            onChange={(v) => {
              setTab(v);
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
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="자원명·신청기관·접수번호" className={`${inputCls} sm:w-60`} aria-label="신청 검색" />
            <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">검색</button>
          </form>
        </div>

        <p className="mt-4 text-sm text-gray-600">
          총 <b className="text-gray-900">{total.toLocaleString()}</b>건
        </p>
        {error && <ErrorBox message={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && data.length === 0 && <Empty>조건에 맞는 신청이 없어요.</Empty>}
        {data && data.length > 0 && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">모음터 신청 목록</caption>
              <thead>
                <tr className="border-y-2 border-gray-800 text-gray-700">
                  <th scope="col" className="w-20 py-2.5 font-semibold">상태</th>
                  <th scope="col" className="text-left font-semibold">자원명 · 신청기관</th>
                  <th scope="col" className="w-36 font-semibold">지역</th>
                  <th scope="col" className="w-24 font-semibold">접수일</th>
                  <th scope="col" className="w-28 font-semibold">마지막 처리</th>
                </tr>
              </thead>
              <tbody>
                {data.map((a) => (
                  <tr key={a.id} className={`border-b border-gray-200 hover:bg-gray-50 ${a.stale ? "bg-danger-50/40" : ""}`}>
                    <td className="py-3 text-center">
                      <AppStatusBadge status={a.status} />
                    </td>
                    <td>
                      <Link href={`/admin/applications/${a.id}`} className="font-medium text-gray-900 hover:text-primary-600 hover:underline">
                        {a.title}
                      </Link>
                      <span className="block text-xs text-gray-500">
                        {a.org} · <span className="font-mono">{a.receipt_no}</span>
                      </span>
                    </td>
                    <td className="text-center text-gray-600">{a.region ?? "-"}</td>
                    <td className="text-center text-gray-600">{formatDay(a.created_at)}</td>
                    <td className="text-center">
                      {a.stale ? (
                        <span className="font-semibold text-danger-700">⚠ {a.idle_days}일째 방치</span>
                      ) : (
                        <span className="text-gray-600">{a.idle_days === 0 ? "오늘" : `${a.idle_days}일 전`}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} size={SIZE} onChange={setPage} />
      </Card>
    </AdminPage>
  );
}
