import { supabase } from "./supabase";
import type { Category } from "./types";

export type SubmissionInput = {
  category: Category;
  name: string;
  address: string;
  address_detail?: string;
  capacity?: string;
  open_hours?: string;
  fee?: string;
  target?: string;
  apply_method?: string;
  provider: string;
  provider_type?: string;
  contact: string;
  description?: string;
  photos?: string[];
};

export type SubmissionStatus = "submitted" | "reviewing" | "approved" | "rejected" | "published";

export const STATUS_STEPS: { value: SubmissionStatus; label: string; desc: string }[] = [
  { value: "submitted", label: "신청", desc: "관리주체가 등록 양식을 제출하고 접수번호를 받아요." },
  { value: "reviewing", label: "검토", desc: "지자체 담당자가 위치·개방 조건을 확인해요. 필요하면 대표 연락처로 연락드려요." },
  { value: "approved", label: "승인", desc: "공유자원으로 적합하다고 확인되면 승인해요." },
  { value: "published", label: "등록·표출", desc: "나눔터 검색과 지도에 표출돼요." },
];

// 주민에게 보여 주는 등록 절차 (개인·기관 공통)
export const REGISTER_STEPS: { label: string; desc: string }[] = [
  { label: "신청", desc: "등록 신청서를 제출했어요. 물품을 맡기는 경우 거점으로 전달해 주세요." },
  { label: "접수", desc: "신청이 접수됐어요. 곧 담당자가 확인을 시작해요." },
  { label: "검수", desc: "담당자가 신청 내용과 상태를 확인하고 있어요." },
  { label: "승인", desc: "공유자원으로 적합한지 최종 확인하는 단계예요." },
  { label: "등록·표출", desc: "등록이 끝나 이웃이 나눔터에서 찾을 수 있어요." },
];

// 기관 신청은 접수번호가 나오는 순간 접수된 것으로 본다
const SUBMISSION_STEP: Record<SubmissionStatus, number> = { submitted: 1, reviewing: 2, approved: 3, published: 4, rejected: 0 };
export const submissionStep = (status: SubmissionStatus) => SUBMISSION_STEP[status];

export const STATUS_BADGE: Record<SubmissionStatus, { label: string; cls: string }> = {
  submitted: { label: "접수", cls: "bg-gray-100 text-gray-700" },
  reviewing: { label: "검수중", cls: "bg-secondary-50 text-secondary-700" },
  approved: { label: "승인", cls: "bg-primary-50 text-primary-700" },
  published: { label: "등록완료", cls: "bg-success-50 text-success-700" },
  rejected: { label: "반려", cls: "bg-danger-50 text-danger-700" },
};

export class SubmitError extends Error {
  constructor(message: string, public captcha = false) {
    super(message);
  }
}

// 신청 → 접수번호. 서버(/api/gather)가 보안문자와 1일 신청 횟수를 확인한다.
export async function submitResource(input: SubmissionInput, captchaToken: string, captchaAnswer: string) {
  const res = await fetch("/api/gather", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ form: input, captchaToken, captchaAnswer }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new SubmitError(data.error ?? "신청 중 오류가 발생했어요.", Boolean(data.captcha));
  return data.receiptNo as string;
}

export async function getSubmissionStatus(receiptNo: string) {
  const { data, error } = await supabase.rpc("submission_status", { p_receipt_no: receiptNo });
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] ?? null) as {
    receipt_no: string;
    name: string;
    status: SubmissionStatus;
    review_note: string | null;
    created_at: string;
    reviewed_at: string | null;
  } | null;
}

// 게시판 (연락처·접수번호는 DB 함수가 내보내지 않음)
export type SubmissionListItem = {
  id: string;
  seq: number;
  category: Category;
  name: string;
  region: string | null;
  provider: string;
  status: SubmissionStatus;
  created_at: string;
  photo: string | null;
  total: number;
};

export type SubmissionDetail = {
  id: string;
  seq: number;
  category: Category;
  name: string;
  address: string;
  address_detail: string | null;
  capacity: number | null;
  open_hours: string | null;
  fee: string | null;
  target: string | null;
  apply_method: string | null;
  provider: string;
  provider_type: string | null;
  description: string | null;
  photos: string[];
  status: SubmissionStatus;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

export const GATHER_PAGE_SIZE = 15;

export async function listSubmissions(f: { status?: SubmissionStatus; q?: string; page?: number }) {
  const { data, error } = await supabase.rpc("list_submissions", {
    p_status: f.status ?? null,
    p_q: f.q?.trim() || null,
    p_page: f.page ?? 1,
    p_size: GATHER_PAGE_SIZE,
  });
  if (error) throw new Error(error.message);
  const items = (data ?? []) as SubmissionListItem[];
  return { items, total: items[0]?.total ?? 0 };
}

export async function getSubmission(id: string) {
  const { data, error } = await supabase.rpc("get_submission", { p_id: id });
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] ?? null) as SubmissionDetail | null;
}
