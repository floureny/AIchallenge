// 관리자 모음터 (0027 admin_gather_inbox / admin_gather_summary)
// 분류는 주민 화면과 같다: 중분류(mid) 공간·물품·교육·강좌 → 소분류(sub) (lib/taxonomy)
// 단계도 주민 화면과 같다: 신청 → 접수 → 검수 → 승인 → 등록·표출
import { REGISTER_STEPS } from "../gather";
import { groupOf as taxonGroup, TAXONOMY, type GroupKey } from "../taxonomy";

export type GatherKind = "org" | "donation" | "goods";
export type GatherState = "active" | "done" | "rejected" | "expired";

export type GatherRow = {
  kind: GatherKind;
  id: string;
  receipt_no: string;
  mid: GroupKey; // 중분류
  sub: string; // 소분류 (공간·교육: 자원 분류, 물품: baby·clothes·books·tools·camping·other)
  item_code: string | null; // 기관: 자원 분류(parking 등) · 기부: 대여 품목 코드(STR 등)
  title: string;
  who: string; // 개인은 가린 이름, 기관은 기관명
  place: string | null; // 거점 또는 지역
  step: number | null;
  state: GatherState;
  raw_status: string;
  created_at: string;
  updated_at: string;
  is_demo: boolean; // 내부 테스트용 가상 데이터 (테스트 후 일괄 삭제)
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
  by_mid: Record<string, number>; // 중분류별 처리할 건
  by_sub: Record<string, number>; // 'goods:baby' 형식
  oldest_stale: { kind: GatherKind; id: string; title: string; who: string; mid: GroupKey; sub: string; step: number | null; idle_days: number }[];
};

// 분류 이름: '물품 › 육아용품'
export function taxonOf(mid: string, sub?: string | null) {
  const g = taxonGroup(mid);
  const i = g?.items.find((x) => x.key === sub);
  return { group: g, item: i, path: [g?.label ?? mid, g && g.items.length > 1 ? i?.label : null].filter(Boolean).join(" › "), icon: i?.icon ?? g?.icon ?? "📦" };
}

// 접수함 주소: 중분류·소분류로 거른 접수함
export const inboxHref = (mid?: GroupKey, sub?: string) => `/admin/gather${mid ? `?mid=${mid}${sub ? `&sub=${sub}` : ""}` : ""}`;

// 중분류마다 접수 말고 따로 있는 운영 화면 (물품: 대여 운영 — 육아용품·의류·도서·공구·캠핑·기타 공통, 화면 안에서 소분류로 거른다)
export const MID_OPERATIONS: Partial<Record<GroupKey, { href: string; label: string; icon: string; desc: string }[]>> = {
  goods: [
    { href: "/admin/baby", label: "대여 현황판", icon: "📋", desc: "거점마다 대여 물품 상태" },
    { href: "/admin/baby/rentals", label: "대여 관리", icon: "🔁", desc: "예약·대여·반납·연체" },
    { href: "/admin/baby/report", label: "수요·실적 리포트", icon: "📈", desc: "찾았지만 없던 품목·작업 실적" },
  ],
};

export const MIDS = TAXONOMY;

// 접수 경로: 같은 물품이라도 대여 품목 기부·개인 물품·기관 등록은 처리 방식이 다르다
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

export const detailHref = (r: Pick<GatherRow, "kind" | "id">) => `/admin/gather/${r.kind}/${r.id}`;
