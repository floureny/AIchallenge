"use client";

import Link from "next/link";
import { useState } from "react";
import { adminCall, ADMIN_SOURCE_LABEL, daysAgo, formatDay, useAdminData } from "@/lib/admin/client";
import type { AdminSource, ResourceFilter, ResourceRow } from "@/lib/admin/types";
import { CATEGORIES, categoryOf, SIDO_LIST } from "@/lib/categories";
import { inputCls, Pagination } from "../ui";
import { AdminPage, Card, Empty, ErrorBox, LinkBadge, Loading, QualityMeter, selectCls, smallBtn, StaleBadge } from "./ui";

const SIZE = 30;
const FLAGS: { value: NonNullable<ResourceFilter["flag"]> | ""; label: string }[] = [
  { value: "", label: "전체" },
  { value: "stale", label: "⏰ 갱신 필요 (90일↑)" },
  { value: "dead", label: "✕ 끊긴 링크" },
  { value: "suspect", label: "! 링크 확인 필요" },
  { value: "lowq", label: "품질 50% 미만" },
  { value: "nolink", label: "예약 링크 없음" },
];

const clean = (f: ResourceFilter) => Object.fromEntries(Object.entries(f).filter(([, v]) => v !== "" && v != null));

// 등록 자원 관리: 찾기 → 고치기·숨기기·갱신 확인
export default function ResourceList() {
  const [filter, setFilter] = useState<ResourceFilter>(() => {
    const p = new URLSearchParams(window.location.search);
    return clean({ flag: p.get("flag") as ResourceFilter["flag"], status: p.get("status") as ResourceFilter["status"], source: p.get("source") as AdminSource }) as ResourceFilter;
  });
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [notice, setNotice] = useState<string | null>(null);
  const { data, error, loading, reload } = useAdminData<ResourceRow[]>("admin_list_resources", { p: clean(filter), p_page: page, p_size: SIZE }, []);
  const total = data?.[0]?.total ?? 0;

  const update = (patch: Partial<ResourceFilter>) => {
    setFilter((f) => ({ ...f, ...patch }));
    setPage(1);
    setSelected(new Set());
  };
  const bulk = async (fn: string, args: Record<string, unknown>, done: string) => {
    try {
      const n = await adminCall<number>(fn, { p_ids: [...selected], ...args });
      setNotice(`${n}건 ${done}`);
      setSelected(new Set());
      reload();
    } catch (e) {
      setNotice((e as Error).message);
    }
  };
  const allOnPage = data?.length ? data.every((r) => selected.has(r.id)) : false;

  return (
    <AdminPage title="자원·갱신 관리" desc="마지막 갱신(수정·동기화·갱신 확인)이 90일을 넘으면 '갱신 필요'로 표시돼요. 내용이 그대로면 '갱신 확인'만 눌러 주세요.">
      <Card>
        <div className="flex flex-wrap gap-2">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              update({ q: q.trim() || undefined });
            }}
            className="flex min-w-60 flex-1 gap-2"
          >
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름·주소·운영기관·관리번호" aria-label="자원 검색" className={inputCls} />
            <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">검색</button>
          </form>
          <select aria-label="출처" value={filter.source ?? ""} onChange={(e) => update({ source: (e.target.value || undefined) as AdminSource })} className={selectCls}>
            <option value="">전체 출처</option>
            {Object.entries(ADMIN_SOURCE_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select aria-label="시·도" value={filter.sido ?? ""} onChange={(e) => update({ sido: e.target.value || undefined })} className={selectCls}>
            <option value="">전체 지역</option>
            {SIDO_LIST.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select aria-label="분류" value={filter.category ?? ""} onChange={(e) => update({ category: (e.target.value || undefined) as ResourceFilter["category"] })} className={selectCls}>
            <option value="">전체 분류</option>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
          <select aria-label="표출 상태" value={filter.status ?? ""} onChange={(e) => update({ status: (e.target.value || undefined) as ResourceFilter["status"] })} className={selectCls}>
            <option value="">전체 상태</option>
            <option value="approved">표출 중</option>
            <option value="hidden">숨김</option>
            <option value="pending">검토 대기</option>
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="점검 항목">
            {FLAGS.map((f) => (
              <button
                key={f.value}
                role="radio"
                aria-checked={(filter.flag ?? "") === f.value}
                onClick={() => update({ flag: (f.value || undefined) as ResourceFilter["flag"] })}
                className={`rounded-full border px-3 py-1 text-sm ${(filter.flag ?? "") === f.value ? "border-primary-500 bg-primary-50 font-semibold text-primary-800" : "border-gray-300 text-gray-700 hover:bg-gray-50"}`}
              >
                {f.label}
              </button>
            ))}
          </div>
          <select aria-label="정렬" value={filter.sort ?? "name"} onChange={(e) => update({ sort: e.target.value as ResourceFilter["sort"] })} className={selectCls}>
            <option value="name">이름순</option>
            <option value="oldest">갱신 오래된 순</option>
            <option value="quality">품질 낮은 순</option>
            <option value="recent">최근 수정 순</option>
          </select>
        </div>

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-gray-600">
            총 <b className="text-gray-900">{total.toLocaleString()}</b>건{selected.size > 0 && <> · {selected.size}건 선택</>}
          </p>
          {selected.size > 0 && (
            <div className="flex flex-wrap gap-2">
              <button onClick={() => bulk("admin_verify_resources", {}, "갱신 확인했어요.")} className={smallBtn}>
                ✓ 갱신 확인
              </button>
              <button onClick={() => bulk("admin_set_resources_status", { p_status: "hidden", p_reason: "관리자 숨김" }, "숨겼어요.")} className={smallBtn}>
                숨기기
              </button>
              <button onClick={() => bulk("admin_set_resources_status", { p_status: "approved" }, "다시 표출했어요.")} className={smallBtn}>
                표출하기
              </button>
            </div>
          )}
        </div>
        {notice && <p className="mt-2 rounded-lg bg-primary-50 p-2 text-sm text-primary-800">{notice}</p>}
        {error && <ErrorBox message={error} onRetry={reload} />}
        {loading && !data && <Loading />}
        {data && data.length === 0 && <Empty>조건에 맞는 자원이 없어요.</Empty>}
        {data && data.length > 0 && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[820px] text-sm">
              <caption className="sr-only">자원 목록</caption>
              <thead>
                <tr className="border-y-2 border-gray-800 text-gray-700">
                  <th scope="col" className="w-10 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="이 페이지 모두 선택"
                      checked={allOnPage}
                      onChange={() => setSelected(allOnPage ? new Set() : new Set(data.map((r) => r.id)))}
                    />
                  </th>
                  <th scope="col" className="text-left font-semibold">자원</th>
                  <th scope="col" className="w-28 font-semibold">출처</th>
                  <th scope="col" className="w-28 font-semibold">품질</th>
                  <th scope="col" className="w-32 font-semibold">마지막 갱신</th>
                  <th scope="col" className="w-24 font-semibold">링크</th>
                  <th scope="col" className="w-16 font-semibold">표출</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className={`border-b border-gray-200 hover:bg-gray-50 ${r.status === "hidden" ? "text-gray-400" : ""}`}>
                    <td className="py-2.5 text-center">
                      <input
                        type="checkbox"
                        aria-label={`${r.name} 선택`}
                        checked={selected.has(r.id)}
                        onChange={() =>
                          setSelected((s) => {
                            const n = new Set(s);
                            if (n.has(r.id)) n.delete(r.id);
                            else n.add(r.id);
                            return n;
                          })
                        }
                      />
                    </td>
                    <td className="max-w-0">
                      <Link href={`/admin/resources/${r.id}`} className="block truncate font-medium text-gray-900 hover:text-primary-600 hover:underline">
                        {r.name}
                      </Link>
                      <span className="block truncate text-xs text-gray-500">
                        {categoryOf(r.category).label} · {[r.sido, r.sigungu].filter(Boolean).join(" ") || "지역 미상"}
                        {r.provider && ` · ${r.provider}`}
                      </span>
                    </td>
                    <td className="text-center text-xs text-gray-700">{ADMIN_SOURCE_LABEL[r.source]}</td>
                    <td className="text-center">
                      <QualityMeter score={r.quality} compact />
                    </td>
                    <td className="text-center text-xs">
                      {r.stale ? <StaleBadge /> : <span className="text-gray-600">{formatDay(r.last_refreshed)}</span>}
                      <span className="block text-gray-400">{daysAgo(r.last_refreshed)}일 전</span>
                    </td>
                    <td className="text-center">
                      <LinkBadge state={r.link_state} />
                    </td>
                    <td className="text-center text-xs">
                      {r.status === "approved" ? <span className="text-success-700">● 표출</span> : r.status === "hidden" ? <span>숨김</span> : <span className="text-amber-700">대기</span>}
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
