"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { adminCall, formatDateTime, useAdminData } from "@/lib/admin/client";
import type { ApplicationStatus, SubmissionFull } from "@/lib/admin/types";
import { categoryOf } from "@/lib/categories";
import { STATUS_STEPS } from "@/lib/gather";
import { photoUrl } from "@/lib/photos";
import { parseRegion } from "@/lib/region";
import { inputCls, primaryBtn } from "../ui";
import ResourceFields, { type ResourceDraft } from "./ResourceFields";
import { AdminPage, AppStatusBadge, Card, dangerBtn, ErrorBox, Loading, smallBtn } from "./ui";

const ACTION_LABEL: Record<string, string> = {
  "status:submitted": "신청으로 되돌림",
  "status:reviewing": "검토 시작",
  "status:approved": "승인",
  "status:rejected": "반려",
  publish: "나눔터에 등록(표출)",
};

// 신청서 → 자원 등록 초안 (관리자가 고쳐서 등록)
function draftFrom(s: SubmissionFull): ResourceDraft {
  const { sido, sigungu } = parseRegion(s.address);
  return {
    category: s.category, name: s.name, address: s.address, address_detail: s.address_detail ?? "", sido: sido ?? "", sigungu: sigungu ?? "",
    lat: "", lng: "", provider: s.provider, contact: s.contact, open_hours: s.open_hours ?? "", fee: s.fee ?? "", target: s.target ?? "",
    apply_method: s.apply_method ?? "", booking_url: "", capacity: s.capacity?.toString() ?? "", description: s.description ?? "",
  };
}

// 주소의 [id]를 읽어 그린다 (페이지에서 Suspense로 감싼다)
export function ApplicationDetailRoute() {
  const { id } = useParams<{ id: string }>();
  return <ApplicationDetail id={id} />;
}

export default function ApplicationDetail({ id }: { id: string }) {
  const { data: s, error, reload } = useAdminData<SubmissionFull | null>("admin_get_application", { p_kind: "private", p_id: id }, []);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [draft, setDraft] = useState<ResourceDraft | null>(null);

  const run = async (fn: string, args: Record<string, unknown>) => {
    setBusy(true);
    setActionError(null);
    try {
      await adminCall(fn, args);
      setNote("");
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  const setStatus = (status: ApplicationStatus) => run("admin_set_application_status", { p_kind: "private", p_id: id, p_status: status, p_note: note || null });

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (s === null) return <p className="py-10 text-center text-gray-500">신청을 찾을 수 없어요.</p>;
  if (!s) return <Loading />;

  const stepIndex = STATUS_STEPS.findIndex((x) => x.value === s.status);
  const d = draft ?? draftFrom(s);
  const rows: [string, React.ReactNode][] = [
    ["분류", categoryOf(s.category).label],
    ["주소", [s.address, s.address_detail].filter(Boolean).join(" ")],
    [s.category === "parking" ? "개방 주차면수" : "수량", s.capacity ?? "-"],
    ["개방 시간", s.open_hours ?? "-"],
    ["요금", s.fee ?? "-"],
    ["이용 대상", s.target ?? "-"],
    ["이용 신청 방법", s.apply_method ?? "-"],
    ["설명", <span key="d" className="whitespace-pre-wrap">{s.description ?? "-"}</span>],
  ];

  return (
    <AdminPage
      title={s.name}
      desc={`접수번호 ${s.receipt_no} · 접수 ${formatDateTime(s.created_at)}`}
      action={
        <Link href="/admin/applications" className={smallBtn}>
          ← 목록
        </Link>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_380px]">
        <div className="space-y-4">
          <Card title="신청 내용">
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
              {rows.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-gray-500">{k}</dt>
                  <dd className="text-gray-900">{v}</dd>
                </div>
              ))}
            </dl>
            {s.photos.length > 0 && (
              <div className="mt-4 flex flex-wrap gap-2">
                {s.photos.map((p, i) => (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img key={p} src={photoUrl(p)} alt={`첨부 사진 ${i + 1}`} className="h-24 w-24 rounded-lg object-cover" />
                ))}
              </div>
            )}
          </Card>

          <Card title="관리주체 (관리자만 보여요)">
            <dl className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[8rem_1fr]">
              <dt className="text-gray-500">기관·단체</dt>
              <dd className="text-gray-900">
                {s.provider} {s.provider_type && <span className="text-gray-500">({s.provider_type})</span>}
              </dd>
              <dt className="text-gray-500">대표 연락처</dt>
              <dd className="text-gray-900">
                <a href={`tel:${s.contact}`} className="text-primary-600 hover:underline">
                  {s.contact}
                </a>
              </dd>
            </dl>
          </Card>

          {s.status === "approved" && (
            <Card title="나눔터 등록 정보" desc="신청 내용을 바탕으로 채웠어요. 좌표를 넣어야 지도에 표시돼요. 확인 후 등록하면 바로 나눔터·AI 검색에 나와요.">
              <ResourceFields value={d} onChange={setDraft} />
              <button
                disabled={busy}
                onClick={() => run("admin_publish_submission", { p_id: id, p: { ...d, is_free: /무료/.test(d.fee) ? true : null } })}
                className={`${primaryBtn} mt-4 w-full py-3 text-base`}
              >
                {busy ? "등록 중…" : "나눔터에 등록(표출)"}
              </button>
            </Card>
          )}
        </div>

        <div className="space-y-4">
          <Card title="처리 단계">
            <div className="mb-3 flex items-center gap-2">
              <AppStatusBadge status={s.status} />
              {s.reviewed_at && <span className="text-xs text-gray-500">처리 {formatDateTime(s.reviewed_at)}</span>}
            </div>
            {s.status === "rejected" ? (
              <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">
                <b>반려 사유</b>
                <br />
                {s.review_note}
              </p>
            ) : (
              <ol className="grid grid-cols-4 gap-1 text-center text-xs">
                {STATUS_STEPS.map((x, i) => (
                  <li key={x.value} className={`rounded-lg px-1 py-2 ${i <= stepIndex ? "bg-primary-500 font-semibold text-white" : "bg-gray-100 text-gray-500"}`}>
                    {i + 1}. {x.label}
                  </li>
                ))}
              </ol>
            )}

            {s.status !== "published" && (
              <div className="mt-4 space-y-2">
                <label className="block">
                  <span className="mb-1 block text-sm font-medium text-gray-700">
                    검토 의견 · 반려 사유 <span className="font-normal text-gray-500">(반려 시 필수, 신청자가 진행 조회에서 봐요)</span>
                  </span>
                  <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={3} maxLength={500} className={inputCls} placeholder="예) 개인 명의 자원은 등록할 수 없어요." />
                </label>
                <div className="flex flex-wrap gap-2">
                  {s.status === "submitted" && (
                    <button disabled={busy} onClick={() => setStatus("reviewing")} className={primaryBtn}>
                      검토 시작
                    </button>
                  )}
                  {s.status === "reviewing" && (
                    <>
                      <button disabled={busy} onClick={() => setStatus("approved")} className={primaryBtn}>
                        ✓ 승인
                      </button>
                      <button disabled={busy} onClick={() => setStatus("submitted")} className={smallBtn}>
                        신청으로 되돌리기
                      </button>
                    </>
                  )}
                  {s.status === "approved" && (
                    <button disabled={busy} onClick={() => setStatus("reviewing")} className={smallBtn}>
                      검토로 되돌리기
                    </button>
                  )}
                  {s.status === "rejected" ? (
                    <button disabled={busy} onClick={() => setStatus("reviewing")} className={smallBtn}>
                      다시 검토하기
                    </button>
                  ) : (
                    <button
                      disabled={busy}
                      onClick={() => {
                        if (!note.trim()) return setActionError("반려 사유를 입력해 주세요. 신청자가 진행 조회에서 볼 수 있어요.");
                        setStatus("rejected");
                      }}
                      className={dangerBtn}
                    >
                      반려
                    </button>
                  )}
                </div>
              </div>
            )}

            {s.status === "published" && s.resources[0] && (
              <div className="mt-4 rounded-lg bg-success-50 p-3 text-sm text-success-700">
                ✓ 나눔터에 등록되어 있어요.{" "}
                <Link href={`/admin/resources/${s.resources[0].id}`} className="font-semibold underline">
                  등록 자원 관리 →
                </Link>
              </div>
            )}
            {actionError && <p className="mt-3 rounded-lg bg-danger-50 p-2 text-sm text-danger-700">{actionError}</p>}
          </Card>

          <Card title="처리 기록">
            {s.actions.length === 0 ? (
              <p className="text-sm text-gray-500">아직 처리 기록이 없어요.</p>
            ) : (
              <ol className="space-y-2 text-sm">
                {s.actions.map((a, i) => (
                  <li key={i} className="border-l-2 border-primary-200 pl-3">
                    <p className="font-medium text-gray-900">{ACTION_LABEL[a.action] ?? a.action}</p>
                    {a.note && <p className="text-gray-700">{a.note}</p>}
                    <p className="text-xs text-gray-500">
                      {a.admin} · {formatDateTime(a.at)}
                    </p>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>
    </AdminPage>
  );
}
