"use client";

// 개인 물품 상세 (모음터 접수함 › 개인 물품)
// 절차: 반입 대기 → 접수 → 검수중 → 승인 → 등록완료(나눔터 표출). 한 단계씩만 넘기고, 언제든 반려할 수 있다.
import { useState } from "react";
import { adminCall, useAdminData } from "@/lib/admin/client";
import { fmtDay } from "@/lib/baby";
import { GOODS_STATUS, goodsStep, PERSONAL_CATEGORIES, type GoodsStatus } from "@/lib/personal-items";
import { photoUrl } from "@/lib/photos";
import StepsProgress from "../../gather/StepsProgress";
import { Card, dangerBtn, Empty, ErrorBox, Loading, smallBtn } from "../ui";

type Row = {
  id: string;
  receipt_no: string;
  category: string;
  item_name: string;
  model: string | null;
  made_year: number | null;
  condition: string;
  description: string | null;
  photos: string[];
  delivery: "dropoff" | "pickup";
  depot: string;
  status: GoodsStatus;
  reject_reason: string | null;
  use_count: number;
  listed: boolean;
  created_at: string;
  expires_at: string;
  donor: string;
  pickup_time?: string | null;
  inspection?: { worker: string; result: "pass" | "fail"; checklist: Record<string, boolean>; note: string | null; at?: string } | null;
  is_demo?: boolean;
  person?: { name: string; phone: string; address: string | null; verified_via: string };
};

// 작업자 화면의 개인 물품 검수 항목과 같다
export const GOODS_CHECK_LABEL: Record<string, string> = { parts: "구성품", working: "작동·사용", clean: "오염·파손 없음", washed: "세척·정리" };

// 지금 단계에서 누를 다음 단계 버튼
const NEXT: Partial<Record<GoodsStatus, { status: GoodsStatus; label: string }>> = {
  submitted: { status: "received", label: "반입 확인 (접수)" },
  received: { status: "inspecting", label: "검수 시작" },
  inspecting: { status: "approved", label: "검수 통과 (승인)" },
  approved: { status: "published", label: "나눔터에 등록·표출" },
};

const categoryOf = (code: string) => PERSONAL_CATEGORIES.find((c) => c.code === code);

// 한 건을 불러와 그린다 (연락처 열람은 기록이 남는다)
export default function GoodsDetailById({ id, onDone }: { id: string; onDone?: () => void }) {
  const { data, error, reload } = useAdminData<Row | null>("admin_baby_goods_get", { p_id: id }, []);
  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (data === null) return <Empty>접수 건을 찾을 수 없어요.</Empty>;
  if (!data) return <Loading />;
  return (
    <GoodsDetail
      key={data.status + data.listed + data.use_count}
      g={data}
      onDone={() => {
        reload();
        onDone?.();
      }}
    />
  );
}

function GoodsDetail({ g, onDone }: { g: Row; onDone: () => void }) {
  const [reason, setReason] = useState("");
  const [uses, setUses] = useState(String(g.use_count));
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const category = categoryOf(g.category);
  const next = NEXT[g.status];
  const ended = g.status === "rejected" || g.status === "expired";

  const run = async (fn: string, args: Record<string, unknown>, done: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await adminCall(fn, { p_id: g.id, ...args });
      setMsg({ ok: true, text: done });
      onDone();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card
      title={`${category?.icon ?? "📦"} ${g.item_name}`}
      desc={`접수번호 ${g.receipt_no} · ${g.depot}`}
      action={<span className={`rounded px-2 py-0.5 text-xs font-semibold ${GOODS_STATUS[g.status].cls}`}>{GOODS_STATUS[g.status].label}</span>}
    >
      {!ended && (
        <div className="mb-4">
          <StepsProgress current={goodsStep(g.status)} />
        </div>
      )}
      <dl className="grid grid-cols-[5.5rem_1fr] gap-y-1 text-sm">
        <dt className="text-gray-500">분류</dt>
        <dd>{category?.label ?? g.category}</dd>
        <dt className="text-gray-500">물품명·연도</dt>
        <dd>
          {g.model ?? "-"} · {g.made_year ?? "모름"}
        </dd>
        <dt className="text-gray-500">물품 상태</dt>
        <dd>{g.condition}</dd>
        <dt className="text-gray-500">설명</dt>
        <dd>{g.description ?? "-"}</dd>
        <dt className="text-gray-500">전달</dt>
        <dd>{g.delivery === "pickup" ? `방문 수거 · ${g.pickup_time ?? "시간 미정"}` : `직접 반입 · 기한 ${fmtDay(g.expires_at)}`}</dd>
      </dl>
      {g.person && (
        <div className="mt-3 rounded-lg bg-gray-50 p-3 text-sm">
          <p className="text-xs font-semibold text-gray-600">등록자 (담당자만 · 열람 기록이 남아요)</p>
          <p className="mt-1">
            {g.person.name} · {g.person.phone}
            {g.person.address && ` · ${g.person.address}`}
          </p>
          <p className="text-xs text-amber-700">{g.person.verified_via}</p>
        </div>
      )}
      {g.photos.length > 0 && (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {g.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={photoUrl(p)} alt="등록 물품" className="h-20 w-20 shrink-0 rounded-lg object-cover" />
          ))}
        </div>
      )}

      {g.inspection && (
        <div className={`mt-3 rounded-lg p-3 text-sm ${g.inspection.result === "pass" ? "bg-success-50" : "bg-danger-50"}`}>
          <p className="font-semibold">
            {g.inspection.result === "pass" ? "✓ 작업자 1차 합격" : "✕ 작업자 1차 불합격"} · {g.inspection.worker}
          </p>
          <p className="mt-1 text-xs text-gray-700">
            {Object.entries(GOODS_CHECK_LABEL)
              .map(([k, l]) => `${g.inspection!.checklist[k] ? "✓" : "✕"} ${l}`)
              .join("  ")}
          </p>
          {g.inspection.note && <p className="mt-1 text-xs text-gray-700">메모: {g.inspection.note}</p>}
          {g.inspection.result === "fail" && g.status === "inspecting" && <p className="mt-1 text-xs font-semibold text-danger-700">작업자가 불합격으로 봤어요. 사유를 적어 반려해 주세요.</p>}
        </div>
      )}
      {g.status === "inspecting" && !g.inspection && <p className="mt-3 rounded-lg bg-gray-100 p-3 text-sm text-gray-700">현장 작업자가 검수 결과를 올리면 여기에 보여요.</p>}

      {g.status === "rejected" && <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">반려됨{g.reject_reason ? `: ${g.reject_reason}` : ""}</p>}
      {g.status === "expired" && <p className="mt-4 rounded-lg bg-gray-100 p-3 text-sm text-gray-700">반입 기한이 지났어요. 늦게 반입됐다면 반입 확인을 눌러 이어서 처리할 수 있어요.</p>}

      {(next || g.status === "expired") && (
        <div className="mt-4 space-y-3">
          <button
            disabled={busy}
            onClick={() => {
              const to = next ?? NEXT.submitted!;
              run("admin_baby_goods_set_status", { p_status: to.status, p_reason: null }, `${GOODS_STATUS[to.status].label} 단계로 넘겼어요.`);
            }}
            className="w-full rounded-lg bg-success-600 py-3 font-bold text-white hover:bg-success-700 disabled:opacity-50"
          >
            ✓ {(next ?? NEXT.submitted!).label}
          </button>
          <div className="rounded-lg border border-danger-200 p-3">
            <p className="text-sm font-semibold text-danger-700">반려</p>
            <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="등록자에게 안내할 사유" className="mt-2 w-full rounded-lg border border-gray-400 px-3 py-2 text-sm" />
            <button
              disabled={busy || reason.trim().length < 2}
              onClick={() => run("admin_baby_goods_set_status", { p_status: "rejected", p_reason: reason.trim() }, "반려했어요.")}
              className={`${dangerBtn} mt-2 w-full`}
            >
              반려 처리
            </button>
          </div>
        </div>
      )}

      {g.status === "published" && (
        <div className="mt-4 space-y-3">
          <div className="flex items-center justify-between gap-2 rounded-lg bg-gray-50 p-3 text-sm">
            <span>
              나눔터 <b>{g.listed ? "표출 중" : "표출 중지"}</b>
            </span>
            <button
              disabled={busy}
              onClick={() => run("admin_baby_goods_set_listed", { p_listed: !g.listed }, g.listed ? "나눔터에서 내렸어요." : "나눔터에 다시 올렸어요.")}
              className={smallBtn}
            >
              {g.listed ? "나눔 종료 (내리기)" : "다시 표출"}
            </button>
          </div>
          <div className="flex items-end gap-2 rounded-lg bg-gray-50 p-3 text-sm">
            <label className="flex-1">
              <span className="text-xs text-gray-600">이웃이 이용한 횟수</span>
              <input type="number" min={0} value={uses} onChange={(e) => setUses(e.target.value)} className="mt-1 w-full rounded-lg border border-gray-400 px-3 py-1.5" />
            </label>
            <button
              disabled={busy || uses === "" || Number(uses) < 0}
              onClick={() => run("admin_baby_goods_set_uses", { p_count: Number(uses) }, "이용 횟수를 저장했어요. 등록자 조회 화면에 보여요.")}
              className={smallBtn}
            >
              저장
            </button>
          </div>
        </div>
      )}

      {msg && <p className={`mt-3 rounded-lg p-3 text-sm ${msg.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.text}</p>}
    </Card>
  );
}
