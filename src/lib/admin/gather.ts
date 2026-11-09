// 관리자 모음터 통합 접수함 (0020 admin_gather_inbox / admin_gather_summary)
// 분류와 단계는 주민의 모음터 등록 화면과 같게 쓴다.
import { categoryOf } from "../categories";
import { REGISTER_STEPS } from "../gather";
import { PERSONAL_CATEGORIES } from "../personal-items";
import type { Category } from "../types";

export type GatherKind = "org" | "donation" | "goods";
export type GatherState = "active" | "done" | "rejected" | "expired";

export type GatherRow = {
  kind: GatherKind;
  id: string;
  receipt_no: string;
  grp: string; // baby · clothes · books · tools · camping · other · org
  item_code: string | null; // 기관: 자원 분류(parking 등) · 기부: 대여 품목 코드(STR 등)
  title: string;
  who: string; // 개인은 가린 이름, 기관은 기관명
  place: string | null; // 거점 또는 지역
  step: number | null;
  state: GatherState;
  raw_status: string;
  created_at: string;
  updated_at: string;
  is_demo: boolean; // 시연용 가상 데이터 (시연 후 일괄 삭제)
  idle_days: number;
  stale: boolean;
  total: number;
};

export type GatherSummary = {
  total: number;
  active: number;
  stale: number;
  rejected: number;
  expired: number;
  by_step: Record<string, number>;
  by_group: Record<string, number>;
  oldest_stale: { kind: GatherKind; id: string; title: string; who: string; grp: string; step: number | null; idle_days: number }[];
};

// 분류 칩: 개인 등록 분류 + 기관
export const GATHER_GROUPS: { value: string; label: string; icon: string }[] = [
  ...PERSONAL_CATEGORIES.map((c) => ({ value: c.code, label: c.label, icon: c.icon })),
  { value: "org", label: "기관 자원", icon: "🏢" },
];
export const groupOf = (grp: string) => GATHER_GROUPS.find((g) => g.value === grp) ?? { value: grp, label: grp, icon: "📦" };

// 접수 경로: 같은 육아용품이라도 대여 품목은 '기부', 그 밖은 '개인 물품'으로 처리 방식이 다르다
export const KIND_LABEL: Record<GatherKind, string> = {
  org: "기관 등록",
  donation: "기부 · 대여 품목",
  goods: "개인 물품",
};

// 목록 탭 (단계)
export const STEP_TABS: { value: string; label: string }[] = [
  { value: "", label: "전체" },
  { value: "stale", label: "⚠ 방치" },
  ...REGISTER_STEPS.map((s, i) => ({ value: String(i), label: i === 4 ? "등록완료" : s.label })),
  { value: "rejected", label: "반려" },
  { value: "expired", label: "기한 만료" },
];

// 단계 배지 (색만으로 구분하지 않도록 글자를 함께)
const STEP_CLS = ["bg-gray-100 text-gray-700", "bg-secondary-50 text-secondary-700", "bg-secondary-50 text-secondary-700", "bg-primary-50 text-primary-700", "bg-success-50 text-success-700"];
export function stepBadge(r: Pick<GatherRow, "step" | "state">) {
  if (r.state === "rejected") return { label: "반려", cls: "bg-danger-50 text-danger-700" };
  if (r.state === "expired") return { label: "기한 만료", cls: "bg-gray-100 text-gray-500" };
  const i = r.step ?? 0;
  return { label: i === 4 ? "등록완료" : REGISTER_STEPS[i].label, cls: STEP_CLS[i] };
}

// 기관 신청은 자원 분류(주차장·회의실 등)를 함께 보여 준다
export const itemLabel = (r: Pick<GatherRow, "grp" | "item_code">) =>
  r.grp === "org" && r.item_code ? `${groupOf("org").label} · ${categoryOf(r.item_code as Category).label}` : groupOf(r.grp).label;

export const detailHref = (r: Pick<GatherRow, "kind" | "id">) => `/admin/gather/${r.kind}/${r.id}`;
