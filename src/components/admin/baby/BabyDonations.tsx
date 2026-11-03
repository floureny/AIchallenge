"use client";

// 기부 접수함: 반입 대기 → 검수 대기 → 승인 대기(작업자 1차 확인 끝) → 담당자 최종 승인(물품 편입) / 불합격
import { useState } from "react";
import { adminCall, formatDateTime, useAdminData } from "@/lib/admin/client";
import { DONATION_STATUS, fmtDay, type DonationStatus } from "@/lib/baby";
import { TRADE_ENABLED } from "@/lib/features";
import { photoUrl } from "@/lib/photos";
import { AdminPage, Card, dangerBtn, Empty, ErrorBox, Loading, Segmented } from "../ui";

type Row = {
  id: string;
  receipt_no: string;
  item: string;
  icon: string;
  needs_check: boolean;
  model: string | null;
  made_year: number | null;
  condition: string;
  delivery: "dropoff" | "pickup";
  depot: string;
  status: DonationStatus;
  created_at: string;
  expires_at: string;
  donor: string;
  photo: string | null;
  inspection: { worker: string; result: "pass" | "fail"; fail_kind: string | null; sanitized: boolean } | null;
};
type Detail = Row & {
  description: string | null;
  photos: string[];
  pickup_time: string | null;
  accept_note: string;
  reject_kind: string | null;
  reject_reason: string | null;
  person: { name: string; phone: string; address: string | null; verified_via: string };
  inspections: { worker: string; checklist: Record<string, boolean>; recall: { title: string }[] | null; result: string; fail_kind: string | null; note: string | null; sanitized: boolean; approved_by: string | null; created_at: string }[];
  asset: { asset_no: string; status: string; rental_count: number } | null;
};

const TABS = [
  { value: "", label: "전체" },
  { value: "awaiting_approval", label: "승인 대기" },
  { value: "received", label: "검수 대기" },
  { value: "submitted", label: "반입 대기" },
  { value: "passed", label: "등록 완료" },
  { value: "rejected", label: "불합격" },
] as const;

const CHECK_LABEL: Record<string, string> = { parts: "부품", frame: "프레임·잠금", wheels: "바퀴·벨트", fabric: "천·쿠션", washed: "세척·소독" };

export default function BabyDonations() {
  const [tab, setTab] = useState<(typeof TABS)[number]["value"]>("");
  const list = useAdminData<Row[]>("admin_baby_donations", { p_status: tab || null }, []);
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <AdminPage title="육아용품 기부 접수함" desc="작업자가 검수·소독을 마친 기부 물품을 담당자가 최종 승인하면 지자체 소유 대여 물품으로 편입되고 나눔터에 바로 표출돼요. 기부자 이름은 가려서 보여요.">
      <Segmented label="상태" value={tab} options={[...TABS]} onChange={(v) => setTab(v)} />
      {list.error && <ErrorBox message={list.error} onRetry={list.reload} />}
      {!list.data && !list.error && <Loading />}
      {list.data && list.data.length === 0 && (
        <Card>
          <Empty>해당하는 기부가 없어요.</Empty>
        </Card>
      )}
      <div className="grid gap-4 lg:grid-cols-[1fr_420px]">
        <ul className="space-y-2">
          {list.data?.map((d) => (
            <li key={d.id}>
              <button
                onClick={() => setOpenId(d.id)}
                className={`flex w-full items-center gap-3 rounded-xl border bg-white p-3 text-left hover:border-primary-300 ${openId === d.id ? "border-primary-500 ring-2 ring-primary-100" : "border-gray-200"}`}
              >
                {d.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={photoUrl(d.photo)} alt="" className="h-12 w-12 shrink-0 rounded-lg object-cover" />
                ) : (
                  <span className="grid h-12 w-12 shrink-0 place-items-center rounded-lg bg-gray-100 text-2xl" aria-hidden>
                    {d.icon}
                  </span>
                )}
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2">
                    <span className={`rounded px-1.5 py-0.5 text-[11px] font-semibold ${DONATION_STATUS[d.status].cls}`}>{DONATION_STATUS[d.status].label}</span>
                    <b className="truncate text-gray-900">
                      {d.item} {d.model && <span className="font-normal text-gray-600">· {d.model}</span>}
                    </b>
                  </span>
                  <span className="block text-xs text-gray-500">
                    {d.receipt_no} · {d.donor} · {d.depot} · {d.delivery === "pickup" ? "방문 수거" : "직접 반입"} · {formatDateTime(d.created_at)}
                  </span>
                </span>
                {d.inspection && (
                  <span className={`shrink-0 text-xs font-semibold ${d.inspection.result === "pass" ? "text-success-700" : "text-danger-700"}`}>
                    {d.inspection.result === "pass" ? "✓ 작업자 합격" : "✕ 작업자 불합격"}
                  </span>
                )}
                {d.needs_check && <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">확인 필수</span>}
              </button>
            </li>
          ))}
        </ul>
        <div className="lg:sticky lg:top-24 lg:self-start">
          {openId ? (
            <DonationDetail
              id={openId}
              onDone={() => {
                list.reload();
              }}
            />
          ) : (
            <Card>
              <Empty>왼쪽에서 기부 건을 고르면 자세히 보여요.</Empty>
            </Card>
          )}
        </div>
      </div>
    </AdminPage>
  );
}

function DonationDetail({ id, onDone }: { id: string; onDone: () => void }) {
  const { data: d, error, reload } = useAdminData<Detail>("admin_baby_donation", { p_id: id }, []);
  const [kind, setKind] = useState<"safety" | "other" | "">("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const decide = async (decision: "approve" | "reject") => {
    setBusy(true);
    setMsg(null);
    try {
      const r = await adminCall<{ asset_no?: string }>("admin_baby_decide", { p_id: id, p_decision: decision, p_reject_kind: kind || null, p_reason: reason || null });
      setMsg({ ok: true, text: decision === "approve" ? `승인했어요. 물품번호 ${r.asset_no} · 나눔터에 바로 반영됐어요.` : "불합격으로 처리하고 기부자에게 안내했어요." });
      reload();
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (!d) return <Loading />;
  const insp = d.inspections[0];

  return (
    <Card title={`${d.icon} ${d.item}`} desc={`접수번호 ${d.receipt_no} · ${d.depot}`} action={<span className={`rounded px-2 py-0.5 text-xs font-semibold ${DONATION_STATUS[d.status].cls}`}>{DONATION_STATUS[d.status].label}</span>}>
      <dl className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
        <dt className="text-gray-500">모델·연도</dt>
        <dd>
          {d.model ?? "-"} · {d.made_year ?? "모름"}
        </dd>
        <dt className="text-gray-500">신청 상태</dt>
        <dd>{d.condition}</dd>
        <dt className="text-gray-500">설명</dt>
        <dd>{d.description ?? "-"}</dd>
        <dt className="text-gray-500">전달</dt>
        <dd>
          {d.delivery === "pickup" ? `방문 수거 · ${d.pickup_time ?? "시간 미정"}` : `직접 반입 · 기한 ${fmtDay(d.expires_at)}`}
        </dd>
        <dt className="text-gray-500">접수 기준</dt>
        <dd className="text-gray-700">{d.accept_note}</dd>
      </dl>
      {d.photos.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {d.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={photoUrl(p)} alt="기부 물품" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
          ))}
        </div>
      )}

      <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm">
        <p className="text-xs font-semibold text-gray-600">기부자 (담당자만 · 열람 기록이 남아요)</p>
        <p className="mt-1">
          {d.person.name} · {d.person.phone}
          {d.person.address && ` · ${d.person.address}`}
        </p>
        <p className="text-xs text-amber-700">{d.person.verified_via}</p>
      </div>

      {insp && (
        <div className={`mt-3 rounded-lg p-3 text-sm ${insp.result === "pass" ? "bg-success-50" : "bg-danger-50"}`}>
          <p className="font-semibold">
            {insp.result === "pass" ? "✓ 작업자 1차 합격" : `✕ 작업자 1차 불합격 (${insp.fail_kind === "safety" ? "안전 문제" : "그 외"})`} · {insp.worker} · {formatDateTime(insp.created_at)}
          </p>
          <p className="mt-1 text-xs text-gray-700">
            {Object.entries(CHECK_LABEL)
              .map(([k, l]) => `${insp.checklist[k] ? "✓" : "✕"} ${l}`)
              .join("  ")}
          </p>
          <p className="mt-1 text-xs text-gray-700">리콜(모의): {insp.recall && insp.recall.length ? insp.recall.map((r) => r.title).join(", ") : "해당 없음"}</p>
          {insp.note && <p className="mt-1 text-xs text-gray-700">메모: {insp.note}</p>}
        </div>
      )}

      {d.status === "awaiting_approval" && (
        <div className="mt-4 space-y-3">
          {insp?.result === "pass" && (
            <button disabled={busy} onClick={() => decide("approve")} className="w-full rounded-lg bg-success-600 py-3 font-bold text-white hover:bg-success-700 disabled:opacity-50">
              ✓ 최종 승인 · 대여 물품으로 편입
            </button>
          )}
          <div className="rounded-lg border border-danger-200 p-3">
            <p className="text-sm font-semibold text-danger-700">불합격 처리</p>
            <div className="mt-2 grid grid-cols-2 gap-2 text-sm">
              <button onClick={() => setKind("safety")} className={`rounded-lg border py-2 ${kind === "safety" ? "border-danger-600 bg-danger-50 font-semibold" : "border-gray-300"}`}>
                안전 문제 → 폐기 안내
              </button>
              <button onClick={() => setKind("other")} className={`rounded-lg border py-2 ${kind === "other" ? "border-danger-600 bg-danger-50 font-semibold" : "border-gray-300"}`}>
                그 외 → {TRADE_ENABLED ? "반환·바꿈터 안내" : "반환 안내"}
              </button>
            </div>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="기부자에게 안내할 사유" className="mt-2 w-full rounded-lg border border-gray-400 px-3 py-2 text-sm" />
            <button disabled={busy || !kind || !reason.trim()} onClick={() => decide("reject")} className={`${dangerBtn} mt-2 w-full`}>
              불합격 처리
            </button>
          </div>
        </div>
      )}
      {(d.status === "submitted" || d.status === "received") && <p className="mt-4 rounded-lg bg-gray-100 p-3 text-sm text-gray-700">현장 작업자가 {d.status === "submitted" ? "반입 확인" : "검수·소독"}을 하면 승인할 수 있어요.</p>}
      {d.asset && (
        <p className="mt-4 rounded-lg bg-success-50 p-3 text-sm text-success-700">
          물품번호 <b className="font-mono">{d.asset.asset_no}</b> · {d.asset.rental_count}회 대여
        </p>
      )}
      {d.status === "rejected" && <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">불합격: {d.reject_reason}</p>}
      {msg && <p className={`mt-3 rounded-lg p-2 text-sm ${msg.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.text}</p>}
    </Card>
  );
}
