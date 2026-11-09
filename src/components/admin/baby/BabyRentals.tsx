"use client";

// 대여 관리: 수령 대기 → 대여중(연장 1회) → 반납 → 소독중 → 대여 가능. 대여자 이름·연락처는 가려서 보여 준다
import { useState } from "react";
import { adminCall, useAdminData } from "@/lib/admin/client";
import { fmtDay, RENTAL_STATUS, type RentalStatus } from "@/lib/baby";
import { AdminPage, Card, Empty, ErrorBox, Loading, Segmented, smallBtn } from "../ui";
import GoodsSubFilter, { subLabel, useGoodsSub } from "./GoodsSubFilter";

type Row = {
  id: string;
  rental_no: string;
  status: RentalStatus;
  asset_no: string;
  item: string;
  icon: string;
  category: string;
  depot: string;
  start_date: string;
  due_date: string;
  extended: boolean;
  damaged: boolean;
  returned_at: string | null;
  overdue: boolean;
  renter: string;
  phone: string;
};

const TABS = [
  { value: "", label: "전체" },
  { value: "reserved", label: "수령 대기" },
  { value: "rented", label: "대여중" },
  { value: "overdue", label: "⚠ 반납 지연" },
  { value: "returned", label: "반납 완료" },
] as const;

export default function BabyRentals() {
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>(() => (new URLSearchParams(window.location.search).get("status") as "overdue") ?? "");
  const { data: all, error, reload } = useAdminData<Row[]>("admin_baby_rentals", { p_status: tab || null }, []);
  const [sub, setSub] = useGoodsSub();
  const data = all && sub ? all.filter((r) => r.category === sub) : all;
  const subCounts: Record<string, number> = {};
  for (const r of all ?? []) subCounts[r.category] = (subCounts[r.category] ?? 0) + 1;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const act = async (r: Row, action: "handover" | "return" | "extend" | "cancel", ok: string) => {
    try {
      await adminCall("admin_baby_rental_action", { p_id: r.id, p_action: action });
      setMsg({ ok: true, text: `${r.rental_no} ${ok}` });
      reload();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  return (
    <AdminPage crumbs={[{ label: "모음터", href: "/admin/gather" }, { label: "물품", href: "/admin/gather?mid=goods" }]} title={sub ? `물품 대여 관리 · ${subLabel(sub)}` : "물품 대여 관리"} desc="현장 작업자 화면에서 처리한 내용도 여기 함께 나와요. 반납된 물품은 '소독중'을 거쳐 다시 대여 가능해져요.">
      <GoodsSubFilter value={sub} onChange={setSub} counts={all ? subCounts : undefined} />
      <Segmented label="상태" value={tab} options={[...TABS]} onChange={setTab} />
      {msg && <p className={`rounded-lg p-3 text-sm ${msg.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.text}</p>}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!data && !error && <Loading />}
      {data && data.length === 0 && (
        <Card>
          <Empty>해당하는 대여가 없어요.</Empty>
        </Card>
      )}
      {data && data.length > 0 && (
        <Card>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                <tr className="border-y-2 border-gray-800 text-gray-700">
                  <th className="w-24 py-2">상태</th>
                  <th className="text-left">물품</th>
                  <th className="w-36">대여자</th>
                  <th className="w-20">수령</th>
                  <th className="w-24">반납 예정</th>
                  <th className="w-56">처리</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => (
                  <tr key={r.id} className={`border-b border-gray-200 ${r.overdue ? "bg-danger-50/50" : ""}`}>
                    <td className="py-2.5 text-center">
                      <span className={`rounded px-2 py-0.5 text-xs font-semibold ${RENTAL_STATUS[r.status].cls}`}>{RENTAL_STATUS[r.status].label}</span>
                    </td>
                    <td>
                      <b className="text-gray-900">
                        {r.icon} {r.item}
                      </b>{" "}
                      <span className="font-mono text-xs text-gray-500">{r.asset_no}</span>
                      <span className="block text-xs text-gray-500">
                        {r.depot} · {r.rental_no}
                      </span>
                    </td>
                    <td className="text-center text-xs text-gray-700">
                      {r.renter}
                      <span className="block text-gray-500">{r.phone}</span>
                    </td>
                    <td className="text-center text-gray-700">{fmtDay(r.start_date)}</td>
                    <td className={`text-center ${r.overdue ? "font-bold text-danger-700" : "text-gray-700"}`}>
                      {r.overdue && "⚠ "}
                      {fmtDay(r.due_date)}
                      {r.extended && <span className="block text-[11px] font-normal text-gray-500">연장됨</span>}
                    </td>
                    <td className="text-center">
                      <div className="flex flex-wrap justify-center gap-1">
                        {r.status === "reserved" && (
                          <>
                            <button onClick={() => act(r, "handover", "수령 처리했어요.")} className={smallBtn}>
                              수령 확인
                            </button>
                            <button onClick={() => act(r, "cancel", "예약을 취소했어요.")} className={smallBtn}>
                              취소
                            </button>
                          </>
                        )}
                        {r.status === "rented" && (
                          <>
                            <button onClick={() => act(r, "return", "반납 처리했어요. 소독 후 대여 가능해져요.")} className={smallBtn}>
                              반납 확인
                            </button>
                            {!r.extended && (
                              <button onClick={() => act(r, "extend", "기간을 연장했어요.")} className={smallBtn}>
                                연장
                              </button>
                            )}
                          </>
                        )}
                        {r.status === "returned" && <span className="text-xs text-gray-500">{r.damaged ? "⚠ 파손 보고" : "정상 반납"}</span>}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </AdminPage>
  );
}
