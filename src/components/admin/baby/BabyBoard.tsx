"use client";

// 대여 물품 현황판: 수기 대장 대신 거점 → 품목 → 물품 하나하나의 상태를 한 화면에서 보고 바꾼다
import Link from "next/link";
import { useState } from "react";
import { adminCall, useAdminData } from "@/lib/admin/client";
import { ASSET_STATUS, fmtDay, type AssetStatus } from "@/lib/baby";
import { AdminPage, Card, ErrorBox, Loading, StatTile } from "../ui";
import GoodsSubFilter, { subLabel, useGoodsSub } from "./GoodsSubFilter";

type Overview = {
  donations: Record<string, number>;
  assets: Record<string, number>;
  rentals_active: number;
  overdue: number;
  work_today: number;
};
type Asset = {
  id: string;
  asset_no: string;
  model: string | null;
  made_year: number | null;
  status: AssetStatus;
  rental_count: number;
  donated: boolean;
  note: string | null;
  rental: { rental_no: string; status: string; start_date: string; due_date: string } | null;
};
type Board = { depot_id: string; depot: string; org: string; address: string; items: { item_type: string; item: string; icon: string; category: string; assets: Asset[] }[] }[];

const MANUAL: AssetStatus[] = ["available", "sanitizing", "inspecting", "retired"];

export default function BabyBoard() {
  const ov = useAdminData<Overview>("admin_baby_overview", {}, []);
  const board = useAdminData<Board>("admin_baby_board", {}, []);
  const [picked, setPicked] = useState<Asset | null>(null);
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const change = async (status: AssetStatus) => {
    if (!picked) return;
    try {
      await adminCall("admin_baby_set_asset", { p_asset_id: picked.id, p_status: status, p_note: note || null });
      setMsg({ ok: true, text: `${picked.asset_no} → ${ASSET_STATUS[status].label}` });
      setPicked(null);
      setNote("");
      board.reload();
      ov.reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const o = ov.data;
  const [sub, setSub] = useGoodsSub();
  // 소분류로 거른 거점·품목 (품목이 없는 거점은 뺀다)
  const boardData = board.data
    ?.map((d) => ({ ...d, items: d.items.filter((it) => !sub || it.category === sub) }))
    .filter((d) => d.items.length > 0);
  const assets = (boardData ?? []).flatMap((d) => d.items.flatMap((it) => it.assets));
  const countOf = (...st: AssetStatus[]) => (board.data ? assets.filter((a) => st.includes(a.status)).length : null);
  const subCounts: Record<string, number> = {};
  for (const d of board.data ?? []) for (const it of d.items) subCounts[it.category] = (subCounts[it.category] ?? 0) + it.assets.filter((a) => a.status !== "retired").length;
  return (
    <AdminPage
      crumbs={[{ label: "모음터", href: "/admin/gather" }, { label: "물품", href: "/admin/gather?mid=goods" }]}
      title={sub ? `물품 대여 현황판 · ${subLabel(sub)}` : "물품 대여 현황판"}
      desc="거점마다 보유한 대여 물품(육아용품·의류·도서·공구·캠핑·기타)이 지금 어떤 상태인지 한눈에 봐요. 수기 대장 대신 여기서 바꾸면 나눔터·AI 검색에 바로 반영돼요. (내부 테스트용 가상 데이터, 거점은 가칭)"
      action={
        <div className="flex gap-2">
          <Link href={`/admin/gather?mid=goods${sub ? `&sub=${sub}` : ""}`} className="rounded-lg bg-primary-500 px-3 py-2 text-sm font-semibold text-white">
            물품 접수 {o?.donations.awaiting_approval ? `· 기부 승인 대기 ${o.donations.awaiting_approval}` : ""}
          </Link>
          <Link href="/worker" target="_blank" className="rounded-lg border border-gray-400 bg-white px-3 py-2 text-sm">
            작업자 화면 ↗
          </Link>
        </div>
      }
    >
      <GoodsSubFilter value={sub} onChange={setSub} counts={board.data ? subCounts : undefined} />
      {ov.error && <ErrorBox message={ov.error} onRetry={ov.reload} />}
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <StatTile label="대여 가능" value={countOf("available")} unit="점" tone="good" />
        <StatTile label="대여·예약 중" value={countOf("rented", "reserved")} unit="점" />
        <StatTile label="소독·검수 중" value={countOf("sanitizing", "inspecting")} unit="점" />
        <StatTile label="반납 지연 (물품 전체)" value={o?.overdue} unit="건" href="/admin/baby/rentals?status=overdue" tone={o?.overdue ? "alert" : "default"} />
        <StatTile label="오늘 현장 작업" value={o?.work_today} unit="건" href="/admin/baby/report" />
      </div>

      {msg && <p className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.text}</p>}
      {board.error && <ErrorBox message={board.error} onRetry={board.reload} />}
      {!board.data && !board.error && <Loading />}

      <div className="flex flex-wrap items-center gap-3 text-xs text-gray-600" aria-label="범례">
        {(Object.keys(ASSET_STATUS) as AssetStatus[]).map((s) => (
          <span key={s} className={`rounded-full px-2 py-0.5 ring-1 ${ASSET_STATUS[s].cls}`}>
            {ASSET_STATUS[s].icon} {ASSET_STATUS[s].label}
          </span>
        ))}
        <span>· ♥ 주민 기부 물품</span>
      </div>

      <div className="grid gap-4 xl:grid-cols-3">
        {boardData?.map((d) => (
          <Card key={d.depot_id} title={d.depot} desc={`${d.org} · ${d.address}`}>
            <ul className="space-y-3">
              {d.items.map((it) => {
                const avail = it.assets.filter((a) => a.status === "available").length;
                const total = it.assets.filter((a) => a.status !== "retired").length;
                return (
                  <li key={it.item_type}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-semibold text-gray-900">
                        {it.icon} {it.item}
                      </span>
                      {avail === 0 ? (
                        <span className="rounded bg-gray-900 px-1.5 py-0.5 text-[11px] font-bold text-white">재고 없음 (0/{total})</span>
                      ) : (
                        <span className="text-xs font-semibold text-success-700">
                          ✓ {avail}/{total} 대여 가능
                        </span>
                      )}
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1.5">
                      {it.assets.map((a) => (
                        <button
                          key={a.id}
                          onClick={() => {
                            setPicked(a);
                            setMsg(null);
                          }}
                          title={`${a.asset_no} · ${ASSET_STATUS[a.status].label}${a.rental ? ` · 반납 예정 ${fmtDay(a.rental.due_date)}` : ""}`}
                          className={`rounded-lg px-2 py-1 text-left text-[11px] ring-1 ${ASSET_STATUS[a.status].cls} ${picked?.id === a.id ? "outline outline-2 outline-primary-500" : ""}`}
                        >
                          <span className="block font-mono font-semibold">
                            {a.donated && "♥ "}
                            {a.asset_no.split("-").slice(1).join("-")}
                          </span>
                          <span className="block">
                            {ASSET_STATUS[a.status].icon} {ASSET_STATUS[a.status].label}
                            {a.rental && ` ~${fmtDay(a.rental.due_date)}`}
                          </span>
                        </button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          </Card>
        ))}
      </div>

      {picked && (
        <div className="fixed inset-x-0 bottom-0 z-[1100] border-t border-gray-300 bg-white p-4 shadow-2xl">
          <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3">
            <div className="min-w-48">
              <p className="font-mono text-sm font-bold text-gray-900">{picked.asset_no}</p>
              <p className="text-xs text-gray-600">
                {picked.model ?? ""} {picked.made_year ? `(${picked.made_year})` : ""} · {picked.rental_count}회 대여 · 지금 {ASSET_STATUS[picked.status].label}
              </p>
            </div>
            {picked.rental ? (
              <p className="text-sm text-gray-700">
                예약·대여 중인 물품이에요 ({picked.rental.rental_no}).{" "}
                <Link href="/admin/baby/rentals" className="text-primary-600 underline">
                  대여 관리에서 처리
                </Link>
              </p>
            ) : (
              <>
                <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="메모 (예: 바퀴 교체 중)" className="min-w-40 flex-1 rounded-lg border border-gray-400 px-3 py-1.5 text-sm" />
                {MANUAL.filter((s) => s !== picked.status).map((s) => (
                  <button key={s} onClick={() => change(s)} className={`rounded-lg px-3 py-1.5 text-sm font-semibold ring-1 ${ASSET_STATUS[s].cls}`}>
                    → {ASSET_STATUS[s].label}
                  </button>
                ))}
              </>
            )}
            <button onClick={() => setPicked(null)} className="ml-auto text-sm text-gray-500 underline">
              닫기
            </button>
          </div>
        </div>
      )}
    </AdminPage>
  );
}
