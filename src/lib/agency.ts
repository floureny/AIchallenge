import { SubmitError } from "./gather";
import { supabase } from "./supabase";

// 모음터: 지자체 담당자용 서비스 등록 신청

export type ServiceType = "parking" | "space" | "goods" | "other";
export type LinkMethod = "link" | "file" | "api";
export type FeeType = "free" | "paid" | "mixed";

export const SERVICE_TYPES: { value: ServiceType; label: string; icon: string; example: string }[] = [
  { value: "parking", label: "공영주차장", icon: "🅿️", example: "예) 광진구 공영주차장 예약" },
  { value: "space", label: "공간 대여", icon: "🏢", example: "예) 광진구 공공시설 통합예약 (회의실·강당·체육관)" },
  { value: "goods", label: "물품 대여", icon: "🧰", example: "예) 광진구 공구도서관" },
  { value: "other", label: "기타", icon: "📦", example: "예) 광진구 평생학습 강좌 신청" },
];

export const LINK_METHODS: { value: LinkMethod; label: string; desc: string }[] = [
  { value: "link", label: "누리집 링크만 연결", desc: "서비스 소개와 예약 누리집 주소만 등록해요. 가장 빠르게 시작할 수 있어요." },
  { value: "file", label: "자원 목록 파일 제출", desc: "주차장·시설·물품 목록을 엑셀(CSV)로 보내 주시면 하나씩 검색되게 등록해요." },
  { value: "api", label: "Open API·공공데이터 연동", desc: "공개된 API나 공공데이터포털 데이터셋을 주기적으로 받아 최신 상태를 유지해요." },
];

export const FEE_TYPES: { value: FeeType; label: string }[] = [
  { value: "free", label: "무료" },
  { value: "paid", label: "유료" },
  { value: "mixed", label: "일부 유료" },
];

export type AgencyService = {
  type: ServiceType;
  name: string;
  url: string;
  resource_count?: string;
  fee?: FeeType | "";
  target?: string;
  description?: string;
};

export type AgencyFile = { path: string; name: string; size: number };

export type AgencyApplicationInput = {
  sido: string;
  sigungu?: string;
  agency: string;
  department: string;
  manager_name: string;
  phone: string;
  email: string;
  services: AgencyService[];
  link_methods: LinkMethod[];
  api_url?: string;
  api_note?: string;
  files: AgencyFile[];
  memo?: string;
};

export const MAX_SERVICES = 10;
export const MAX_FILES = 3;
const FILE_BUCKET = "agency-files";
const FILE_TYPES: Record<string, string> = {
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  xls: "application/vnd.ms-excel",
  csv: "text/csv",
};

// 공공기관 메일(korea.kr, ○○.go.kr)이면 담당자 확인이 빠르다 (DB의 official_email과 같은 규칙)
export const isOfficialEmail = (email: string) => /@(korea\.kr|([a-z0-9-]+\.)*go\.kr)$/i.test(email.trim());

// 자원 목록 파일은 비공개 저장소에 올린다 (관리자만 내려받을 수 있음)
export async function uploadAgencyFile(file: File): Promise<AgencyFile> {
  const ext = file.name.split(".").pop()?.toLowerCase() ?? "";
  if (!FILE_TYPES[ext]) throw new Error("엑셀(xlsx, xls) 또는 CSV 파일만 올릴 수 있어요.");
  if (file.size > 10 * 1024 * 1024) throw new Error("파일 용량이 너무 커요 (최대 10MB).");
  const path = `applications/${crypto.randomUUID()}.${ext}`;
  const { error } = await supabase.storage.from(FILE_BUCKET).upload(path, file, { contentType: FILE_TYPES[ext], upsert: false });
  if (error) throw new Error(`파일을 올리지 못했어요: ${error.message}`);
  return { path, name: file.name, size: file.size };
}

// 신청 → 접수번호. 서버(/api/gather/agency)가 보안문자와 1일 신청 횟수를 확인한다.
export async function submitAgencyApplication(input: AgencyApplicationInput, captchaToken: string, captchaAnswer: string) {
  const res = await fetch("/api/gather/agency", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ form: input, captchaToken, captchaAnswer }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new SubmitError(data.error ?? "신청 중 오류가 발생했어요.", Boolean(data.captcha));
  return data.receiptNo as string;
}
