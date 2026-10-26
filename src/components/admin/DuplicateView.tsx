"use client";

import Link from "next/link";
import { useState } from "react";
import { adminCall, ADMIN_SOURCE_LABEL, formatDateTime, useAdminData } from "@/lib/admin/client";
import type { DupSide, DuplicatePair } from "@/lib/admin/types";
import { categoryOf, SIDO_LIST } from "@/lib/categories";
import { Pagination } from "../ui";
import { AdminPage, Card, Empty, ErrorBox, Loading, QualityMeter, Segmented, selectCls, smallBtn } from "./ui";

const REASON: Record<DuplicatePair["reason"], string> = {
  same_booking: "같은 예약 서비스",
  same_address: "주소 같음",
  near_similar: "가까운 곳·비슷한 이름",
};
const RESULT: Record<DuplicatePair["status"], string> = { pending: "", merged: "합침", hidden: "숨김", dismissed: "다른 시설" };
const SIZE = 10;

export default function DuplicateView() {
  const [status, setStatus] = useState<DuplicatePair["status"]>("pending");
  const [sido, setSido] = useState("");
  const [page, setPage] = useState(1);
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState<number | "refresh" | null>(null);
  const { data, error, loading, reload } = useAdminData<{ total: number; items: DuplicatePair[] }>(
    "admin_list_duplicates",
    { p_status: status, p_sido: sido || null, p_page: page, p_size: SIZE },
    [],
  );

  const resolve = async (id: number, action: string, text: string) => {
    setBusy(id);
    try {
      await adminCall("admin_resolve_duplicate", { p_id: id, p_action: action });
      setNotice({ ok: true, text });
      reload();
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };
  const refresh = async () => {
    setBusy("refresh");
    try {
      const n = await adminCall<number>("admin_refresh_duplicates", { p_sido: sido || null });
      setNotice({ ok: true, text: n ? `새 중복 후보 ${n}건을 찾았어요.` : "새로 찾은 후보가 없어요." });
      reload();
    } catch (e) {
      setNotice({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(null);
    }
  };

  return (
    <AdminPage
      title="중복 병합"
      desc="공유누리 자원과 지자체·서울시·공공데이터·민간 자원이 같은 시설로 보이면 합치거나 한쪽을 숨겨요. 합치면 남길 쪽의 빈 칸을 다른 쪽 값으로 채우고, 다른 쪽은 숨겨요."
      action={
        <button onClick={refresh} disabled={busy === "refresh"} className={smallBtn}>
          {busy === "refresh" ? "찾는 중…" : "🔍 후보 다시 찾기"}
        </button>
      }
    >
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          label="처리 상태"
          value={status}
          options={[
            { value: "pending", label: "처리 대기" },
            { value: "merged", label: "합침" },
            { value: "hidden", label: "숨김" },
            { value: "dismissed", label: "다른 시설" },
          ]}
          onChange={(v) => {
            setStatus(v);
            setPage(1);
          }}
        />
        <select aria-label="시·도" value={sido} onChange={(e) => (setSido(e.target.value), setPage(1))} className={selectCls}>
          <option value="">전체 지역</option>
          {SIDO_LIST.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <span className="text-sm text-gray-600">
          {data ? `${data.total.toLocaleString()}쌍` : ""}
        </span>
      </div>
      {notice && <p className={`rounded-lg p-3 text-sm ${notice.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{notice.text}</p>}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {loading && !data && <Loading />}
      {data && data.items.length === 0 && (
        <Card>
          <Empty>{status === "pending" ? "✓ 처리할 중복 후보가 없어요." : "해당하는 기록이 없어요."}</Empty>
        </Card>
      )}

      <ul className="space-y-3">
        {data?.items.map((p) => (
          <li key={p.id}>
            <Card>
              <div className="mb-3 flex flex-wrap items-center gap-2 text-xs">
                <span className="rounded-full bg-primary-50 px-2 py-0.5 font-semibold text-primary-800">{REASON[p.reason]}</span>
                <span className="text-gray-600">이름 비슷함 {Math.round(p.name_sim * 100)}%</span>
                <span className="text-gray-600">{p.distance_m != null ? `거리 ${p.distance_m.toLocaleString()}m` : "좌표 없음"}</span>
                {p.status !== "pending" && (
                  <span className="ml-auto text-gray-500">
                    {RESULT[p.status]} · {p.resolved_by} · {formatDateTime(p.resolved_at)}
                  </span>
                )}
              </div>
              <div className="grid gap-3 md:grid-cols-2">
                <Side label="A" r={p.a} other={p.b} />
                <Side label="B" r={p.b} other={p.a} />
              </div>
              {p.status === "pending" && (
                <div className="mt-3 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
                  <button disabled={busy === p.id} onClick={() => resolve(p.id, "keep_a", `A(${p.a.name})를 남기고 합쳤어요.`)} className="rounded-lg bg-primary-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50">
                    A 남기고 합치기
                  </button>
                  <button disabled={busy === p.id} onClick={() => resolve(p.id, "keep_b", `B(${p.b.name})를 남기고 합쳤어요.`)} className="rounded-lg bg-primary-500 px-3 py-1.5 text-sm font-semibold text-white hover:bg-primary-600 disabled:opacity-50">
                    B 남기고 합치기
                  </button>
                  <button disabled={busy === p.id} onClick={() => resolve(p.id, "hide_a", "A를 숨겼어요.")} className={smallBtn}>
                    A만 숨기기
                  </button>
                  <button disabled={busy === p.id} onClick={() => resolve(p.id, "hide_b", "B를 숨겼어요.")} className={smallBtn}>
                    B만 숨기기
                  </button>
                  <button disabled={busy === p.id} onClick={() => resolve(p.id, "dismiss", "다른 시설로 표시했어요. 다시 후보로 나오지 않아요.")} className={`${smallBtn} ml-auto`}>
                    다른 시설이에요
                  </button>
                </div>
              )}
            </Card>
          </li>
        ))}
      </ul>
      <Pagination page={page} total={data?.total ?? 0} size={SIZE} onChange={setPage} />
    </AdminPage>
  );
}

// 한쪽 자원: 다른 쪽과 값이 다른 칸은 굵게, 비어 있으면 '비어 있음'
function Side({ label, r, other }: { label: string; r: DupSide; other: DupSide }) {
  const rows: [string, string | null, string | null][] = [
    ["분류", categoryOf(r.category).label, categoryOf(other.category).label],
    ["주소", [r.address, r.address_detail].filter(Boolean).join(" ") || null, [other.address, other.address_detail].filter(Boolean).join(" ") || null],
    ["운영기관", r.provider, other.provider],
    ["연락처", r.contact, other.contact],
    ["예약 주소", r.booking_url, other.booking_url],
  ];
  return (
    <div className={`rounded-xl border p-3 ${r.status === "hidden" ? "border-dashed border-gray-300 opacity-60" : "border-gray-200"}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs text-gray-500">
            <b className="mr-1 text-gray-900">{label}</b>
            {ADMIN_SOURCE_LABEL[r.source]}
            {r.status === "hidden" && " · 숨김"}
          </p>
          <Link href={`/admin/resources/${r.id}`} className="font-semibold text-gray-900 hover:text-primary-600 hover:underline">
            {r.name}
          </Link>
        </div>
        <QualityMeter score={r.quality} compact />
      </div>
      <dl className="mt-2 grid grid-cols-[4.5rem_1fr] gap-y-1 text-xs">
        {rows.map(([k, v, o]) => (
          <div key={k} className="contents">
            <dt className="text-gray-500">{k}</dt>
            <dd className={`break-all ${!v ? "text-gray-400" : v !== o ? "font-semibold text-gray-900" : "text-gray-700"}`}>{v ?? "비어 있음"}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
