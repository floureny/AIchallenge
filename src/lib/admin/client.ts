// 관리자 화면(브라우저) → /api/admin/rpc. 로그인이 풀렸으면 로그인 화면으로 보낸다.
"use client";

import { useCallback, useEffect, useState } from "react";
import type { AdminSource, ApplicationStatus, LinkState } from "./types";

export class AdminError extends Error {}

export async function adminCall<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch("/api/admin/rpc", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ fn, args }),
  });
  if (res.status === 401) {
    // 훅 밖이라 router를 쓸 수 없고, 세션이 끝났으니 화면 상태도 버리는 편이 맞다
    // eslint-disable-next-line @next/next/no-location-assign-relative-destination
    window.location.href = `/admin/login?next=${encodeURIComponent(window.location.pathname)}`;
    throw new AdminError("로그인이 필요해요.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new AdminError(body.error ?? "처리 중 오류가 발생했어요.");
  return body.data as T;
}

// 불러오기 + 다시 불러오기. deps가 바뀌면 다시 부른다
// 새로 불러오는 동안에는 앞서 받은 자료를 그대로 보여 준다
export function useAdminData<T>(fn: string, args: Record<string, unknown>, deps: unknown[]) {
  const [state, setState] = useState<{ key: string; data: T | null; error: string | null } | null>(null);
  const [tick, setTick] = useState(0);
  const argsKey = JSON.stringify(args);
  const requestKey = `${fn}|${argsKey}|${tick}|${JSON.stringify(deps)}`;

  useEffect(() => {
    let alive = true;
    adminCall<T>(fn, JSON.parse(argsKey))
      .then((data) => alive && setState({ key: requestKey, data, error: null }))
      .catch((e) => alive && setState((prev) => ({ key: requestKey, data: prev?.data ?? null, error: e.message })));
    return () => {
      alive = false;
    };
  }, [fn, argsKey, requestKey]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return {
    data: state?.data ?? null,
    error: state?.key === requestKey ? state.error : null,
    loading: state?.key !== requestKey,
    reload,
  };
}

// ---------- 화면 표시용 이름 ----------

export const ADMIN_SOURCE_LABEL: Record<AdminSource, string> = {
  local: "지자체 등록",
  seoul: "서울시 공공예약",
  eshare: "공유누리",
  opendata: "공공데이터",
  private: "민간",
};

export const APP_STATUS: Record<ApplicationStatus, { label: string; cls: string }> = {
  submitted: { label: "신청", cls: "bg-gray-100 text-gray-700" },
  reviewing: { label: "검토중", cls: "bg-secondary-50 text-secondary-700" },
  approved: { label: "승인", cls: "bg-primary-50 text-primary-700" },
  published: { label: "등록완료", cls: "bg-success-50 text-success-700" },
  rejected: { label: "반려", cls: "bg-danger-50 text-danger-700" },
};

// 상태는 색만으로 구분하지 않도록 아이콘·글자를 함께 쓴다
export const LINK_STATE: Record<LinkState, { label: string; icon: string; cls: string }> = {
  ok: { label: "정상", icon: "✓", cls: "text-success-700" },
  suspect: { label: "확인 필요", icon: "!", cls: "text-amber-700" },
  dead: { label: "끊긴 링크", icon: "✕", cls: "text-danger-700" },
  unchecked: { label: "점검 전", icon: "…", cls: "text-gray-500" },
  none: { label: "링크 없음", icon: "–", cls: "text-gray-400" },
};

export const formatDateTime = (iso: string | null) =>
  iso ? new Date(iso).toLocaleString("ko-KR", { year: "2-digit", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" }) : "-";
export const formatDay = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ko-KR") : "-");
// 그 시각이 지금보다 hours시간 넘게 지났는지 (기록이 없으면 지난 것으로 본다)
export const olderThanHours = (iso: string | null, hours: number) => !iso || Date.parse(iso) < Date.now() - hours * 3600_000;
export const daysAgo = (iso: string | null) => (iso ? Math.floor((Date.now() - Date.parse(iso)) / 86_400_000) : null);
export function relative(iso: string | null) {
  if (!iso) return "기록 없음";
  const m = Math.floor((Date.now() - Date.parse(iso)) / 60_000);
  if (m < 1) return "방금";
  if (m < 60) return `${m}분 전`;
  if (m < 60 * 24) return `${Math.floor(m / 60)}시간 전`;
  return `${Math.floor(m / 1440)}일 전`;
}
