// 육아용품 모음터: 기부 → 반입 → 검수·소독 → 물품 편입 → 대여·반납 (시연용: 거점 가칭·인물 가명·가상 인증)
import { supabase } from "./supabase";
import type { Resource } from "./types";

export type BabyStock = {
  resource_id: string;
  depot_id: string;
  item_type: string;
  available: number; // 지금 빌릴 수 있는 수
  total: number; // 보유 수 (폐기 제외)
  in_use: number; // 예약·대여 중
  preparing: number; // 검수·소독 중
  next_due: string | null; // 가장 빠른 반납 예정일
  rental_days: number;
};

export type DonationStatus = "submitted" | "received" | "inspecting" | "awaiting_approval" | "passed" | "rejected" | "expired";
export type AssetStatus = "inspecting" | "sanitizing" | "available" | "reserved" | "rented" | "retired";
export type RentalStatus = "reserved" | "rented" | "returned" | "canceled";
export type Notice = { message: string; at: string };

// 나눔터 카드 중 육아용품 대여(거점 × 품목)인지
export const isBabyItem = (r: Pick<Resource, "source" | "external_id">) => r.source === "local" && !!r.external_id?.startsWith("baby-");

export const DONATION_STEPS: { value: DonationStatus; label: string; desc: string }[] = [
  { value: "submitted", label: "기부 접수", desc: "기부 의사가 접수됐어요" },
  { value: "received", label: "거점 반입", desc: "물품이 거점에 들어왔어요" },
  { value: "awaiting_approval", label: "검수·소독", desc: "현장 작업자가 확인하고 소독했어요" },
  { value: "passed", label: "대여 물품 등록", desc: "담당자 최종 승인 → 이웃이 빌려 쓸 수 있어요" },
];

export const DONATION_STATUS: Record<DonationStatus, { label: string; cls: string }> = {
  submitted: { label: "반입 대기", cls: "bg-gray-100 text-gray-700" },
  received: { label: "검수 대기", cls: "bg-secondary-50 text-secondary-700" },
  inspecting: { label: "검수중", cls: "bg-secondary-50 text-secondary-700" },
  awaiting_approval: { label: "승인 대기", cls: "bg-amber-100 text-amber-800" },
  passed: { label: "대여 물품 등록", cls: "bg-success-50 text-success-700" },
  rejected: { label: "불합격", cls: "bg-danger-50 text-danger-700" },
  expired: { label: "기한 만료", cls: "bg-gray-100 text-gray-500" },
};

export const ASSET_STATUS: Record<AssetStatus, { label: string; cls: string; icon: string }> = {
  available: { label: "대여 가능", cls: "bg-success-50 text-success-700 ring-success-600", icon: "✓" },
  reserved: { label: "예약됨", cls: "bg-primary-50 text-primary-800 ring-primary-400", icon: "◷" },
  rented: { label: "대여중", cls: "bg-gray-100 text-gray-700 ring-gray-400", icon: "↗" },
  sanitizing: { label: "소독중", cls: "bg-secondary-50 text-secondary-700 ring-secondary-400", icon: "🧼" },
  inspecting: { label: "검수·수리중", cls: "bg-amber-50 text-amber-800 ring-amber-400", icon: "🔧" },
  retired: { label: "폐기", cls: "bg-white text-gray-400 ring-gray-200 line-through", icon: "✕" },
};

export const RENTAL_STATUS: Record<RentalStatus, { label: string; cls: string }> = {
  reserved: { label: "수령 대기", cls: "bg-primary-50 text-primary-800" },
  rented: { label: "대여중", cls: "bg-gray-100 text-gray-700" },
  returned: { label: "반납 완료", cls: "bg-success-50 text-success-700" },
  canceled: { label: "취소", cls: "bg-gray-100 text-gray-400" },
};

export const WORK_TASK: Record<string, string> = {
  receive: "반입 확인",
  inspect: "검수",
  sanitize: "세척·소독",
  return_check: "반납 확인",
  handover: "대여 물품 전달",
};

// 카드의 '대여 현황' 칸 (목록에서 한 번에)
export async function getBabyStock(ids: string[]) {
  const map = new Map<string, BabyStock>();
  if (!ids.length) return map;
  const { data, error } = await supabase.rpc("baby_stock", { p_ids: ids });
  if (error) throw error;
  for (const row of (data ?? []) as BabyStock[]) map.set(row.resource_id, row);
  return map;
}

export const fmtDay = (iso: string | null) => {
  if (!iso) return "-";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00+09:00` : iso);
  return `${d.getMonth() + 1}/${d.getDate()}`;
};
