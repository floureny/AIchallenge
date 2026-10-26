"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import { adminCall, ADMIN_SOURCE_LABEL, daysAgo, formatDateTime, olderThanHours, useAdminData } from "@/lib/admin/client";
import type { ResourceFull } from "@/lib/admin/types";
import { primaryBtn } from "../ui";
import ResourceFields, { type ResourceDraft } from "./ResourceFields";
import { AdminPage, Card, ErrorBox, LinkBadge, Loading, QualityMeter, smallBtn, StaleBadge } from "./ui";

const ACTION_LABEL: Record<string, string> = {
  update: "내용 수정", verify: "갱신 확인", hide: "숨김", show: "다시 표출", merge: "중복 병합으로 숨김", merge_keep: "중복 병합 (남긴 쪽)",
};

// 동기화로 받는 출처는 다음 동기화 때 원본 값으로 덮어써지는 칸이 있다
const SYNC_NOTE: Partial<Record<ResourceFull["source"], string>> = {
  eshare: "공유누리 자원이에요. 이름·주소·좌표·예약 주소·사진은 다음 동기화 때 공유누리 원본 값으로 바뀌어요. 운영시간·요금 등 공유누리에 없는 칸은 유지돼요.",
  seoul: "서울시 공공서비스예약 자원이에요. 다음 동기화 때 모든 칸이 서울시 원본 값으로 바뀌어요. 잘못된 정보는 원본 기관에 수정을 요청해 주세요.",
};

const toDraft = (r: ResourceFull): ResourceDraft => ({
  category: r.category, name: r.name, address: r.address ?? "", address_detail: r.address_detail ?? "", sido: r.sido ?? "", sigungu: r.sigungu ?? "",
  lat: r.lat?.toString() ?? "", lng: r.lng?.toString() ?? "", provider: r.provider ?? "", contact: r.contact ?? "", open_hours: r.open_hours ?? "",
  fee: r.fee ?? "", target: r.target ?? "", apply_method: r.apply_method ?? "", booking_url: r.booking_url ?? "", capacity: r.capacity?.toString() ?? "",
  description: r.description ?? "", image_url: r.image_url ?? "",
});

// 주소의 [id]를 읽어 그린다 (페이지에서 Suspense로 감싼다)
export function ResourceEditorRoute() {
  const { id } = useParams<{ id: string }>();
  return <ResourceEditor id={id} />;
}

export default function ResourceEditor({ id }: { id: string }) {
  const { data: r, error, reload } = useAdminData<ResourceFull | null>("admin_get_resource", { p_id: id }, []);
  const [draft, setDraft] = useState<ResourceDraft | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);
  const [hideReason, setHideReason] = useState("");

  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await adminCall(fn, args);
      setMessage({ ok: true, text: ok });
      setDraft(null);
      reload();
    } catch (e) {
      setMessage({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (error) return <ErrorBox message={error} onRetry={reload} />;
  if (r === null) return <p className="py-10 text-center text-gray-500">자원을 찾을 수 없어요.</p>;
  if (!r) return <Loading />;

  const d = draft ?? toDraft(r);
  const changed = draft !== null && JSON.stringify(draft) !== JSON.stringify(toDraft(r));
  const stale = olderThanHours(r.last_refreshed, 90 * 24);

  return (
    <AdminPage
      title={r.name}
      desc={`${ADMIN_SOURCE_LABEL[r.source]} · 관리번호 ${r.external_id ?? "-"}`}
      action={
        <Link href="/admin/resources" className={smallBtn}>
          ← 목록
        </Link>
      }
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <Card title="내용 수정">
          {SYNC_NOTE[r.source] && <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-900">⚠ {SYNC_NOTE[r.source]}</p>}
          <ResourceFields value={d} onChange={setDraft} withImage />
          <div className="mt-4 flex gap-2">
            <button disabled={busy || !changed} onClick={() => act("admin_update_resource", { p_id: id, p: { ...d, is_free: /무료/.test(d.fee) ? true : r.is_free } }, "저장했어요. 갱신일이 오늘로 바뀌었어요.")} className={`${primaryBtn} flex-1 py-2.5`}>
              {busy ? "저장 중…" : "저장"}
            </button>
            {changed && (
              <button onClick={() => setDraft(null)} className={smallBtn}>
                되돌리기
              </button>
            )}
          </div>
          {message && <p className={`mt-3 rounded-lg p-2 text-sm ${message.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{message.text}</p>}
        </Card>

        <div className="space-y-4">
          <Card title="데이터 품질">
            <div className="flex items-center justify-between">
              <QualityMeter score={r.quality} />
              <span className="text-xs text-gray-500">필수 10개 중 {10 - r.missing.length}개</span>
            </div>
            {r.missing.length > 0 && (
              <p className="mt-2 text-sm text-gray-700">
                비어 있는 항목: <span className="font-medium text-danger-700">{r.missing.join(", ")}</span>
              </p>
            )}
          </Card>

          <Card title="갱신">
            <div className="flex items-center gap-2 text-sm">
              {stale && <StaleBadge />}
              <span className="text-gray-700">
                마지막 갱신 {formatDateTime(r.last_refreshed)} ({daysAgo(r.last_refreshed)}일 전)
              </span>
            </div>
            <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-y-1 text-xs text-gray-600">
              <dt>수정</dt>
              <dd>{formatDateTime(r.updated_at)}</dd>
              <dt>동기화</dt>
              <dd>{formatDateTime(r.synced_at)}</dd>
              <dt>갱신 확인</dt>
              <dd>{formatDateTime(r.verified_at)}</dd>
            </dl>
            <button disabled={busy} onClick={() => act("admin_verify_resources", { p_ids: [id] }, "갱신 확인했어요. 갱신일이 오늘로 바뀌었어요.")} className={`${smallBtn} mt-3 w-full`}>
              ✓ 내용 변동 없음 (갱신 확인)
            </button>
          </Card>

          <Card title="예약 링크">
            {r.link ? (
              <div className="space-y-1 text-sm">
                <LinkBadge state={r.link.state} />
                <p className="text-xs text-gray-600">
                  {r.link.status_code ? `HTTP ${r.link.status_code}` : ""} {r.link.error ?? ""} · 점검 {formatDateTime(r.link.checked_at)}
                  {r.link.fail_count > 0 && ` · 연속 ${r.link.fail_count}회 실패`}
                </p>
              </div>
            ) : (
              <LinkBadge state={r.booking_url ? "unchecked" : "none"} />
            )}
            {r.booking_url && (
              <a href={r.booking_url} target="_blank" rel="noopener noreferrer" className="mt-2 block truncate text-xs text-primary-600 hover:underline">
                {r.booking_url} ↗
              </a>
            )}
          </Card>

          <Card title="표출">
            {r.status === "hidden" ? (
              <>
                <p className="text-sm text-gray-700">
                  숨김 중이에요{r.hidden_reason ? ` (${r.hidden_reason})` : ""}.
                  {r.merged_into && (
                    <>
                      {" "}
                      병합된 자원:{" "}
                      <Link href={`/admin/resources/${r.merged_into}`} className="text-primary-600 hover:underline">
                        {r.merged_into_name}
                      </Link>
                    </>
                  )}
                </p>
                <button disabled={busy} onClick={() => act("admin_set_resources_status", { p_ids: [id], p_status: "approved" }, "다시 표출했어요.")} className={`${primaryBtn} mt-3 w-full`}>
                  다시 표출하기
                </button>
              </>
            ) : (
              <>
                <p className="text-sm text-gray-700">{r.status === "approved" ? "● 나눔터·AI 검색에 나오고 있어요." : "검토 대기 중이에요."}</p>
                <input value={hideReason} onChange={(e) => setHideReason(e.target.value)} placeholder="숨기는 이유 (예: 운영 중단)" aria-label="숨기는 이유" className="mt-3 w-full rounded-lg border border-gray-400 px-3 py-1.5 text-sm" />
                <div className="mt-2 flex gap-2">
                  <button disabled={busy} onClick={() => act("admin_set_resources_status", { p_ids: [id], p_status: "hidden", p_reason: hideReason || "관리자 숨김" }, "숨겼어요.")} className={`${smallBtn} flex-1`}>
                    숨기기
                  </button>
                  {r.status === "pending" && (
                    <button disabled={busy} onClick={() => act("admin_set_resources_status", { p_ids: [id], p_status: "approved" }, "표출했어요.")} className={`${primaryBtn} flex-1`}>
                      표출하기
                    </button>
                  )}
                </div>
              </>
            )}
            <p className="mt-3 text-xs text-gray-500">
              최근 30일 카드 열람 {r.views_30d.open.toLocaleString()}회 · 예약 이동 {r.views_30d.booking.toLocaleString()}회
            </p>
          </Card>

          <Card title="작업 기록">
            {r.actions.length === 0 ? (
              <p className="text-sm text-gray-500">기록이 없어요.</p>
            ) : (
              <ol className="space-y-1.5 text-sm">
                {r.actions.map((a, i) => (
                  <li key={i} className="border-l-2 border-primary-200 pl-3">
                    <span className="font-medium text-gray-900">{ACTION_LABEL[a.action] ?? a.action}</span>
                    {a.note && <span className="text-gray-600"> · {a.note}</span>}
                    <span className="block text-xs text-gray-500">{formatDateTime(a.at)}</span>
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
