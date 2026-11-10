// 엑셀 일괄 가져오기·내보내기: 칸 이름(한글) ↔ DB 칸, 행 검증 (DB의 private.validate_resource와 같은 규칙)
import { CATEGORIES } from "../categories";
import { parseRegion } from "../region";
import type { Category } from "../types";
import type { ImportRow } from "./types";

type Col = { key: keyof ImportRow; header: string; aliases?: string[]; example: [string, string]; note: string };

export const IMPORT_COLUMNS: Col[] = [
  { key: "external_id", header: "관리번호", aliases: ["ID", "번호"], example: ["GJ-P-001", ""], note: "기관에서 쓰는 고유번호. 같은 번호로 다시 올리면 고쳐져요. 비우면 '이름+주소'로 구분해요." },
  { key: "name", header: "자원명", aliases: ["이름", "시설명", "자원 이름"], example: ["구의1동 공영주차장", "광진구 공구도서관 전동드릴"], note: "필수" },
  { key: "category", header: "분류", example: ["주차장", "물품"], note: `필수 · ${CATEGORIES.map((c) => c.label).join(", ")} 중 하나` },
  { key: "class_name", header: "세부분류", example: ["노외 공영", "공구"], note: "" },
  { key: "address", header: "주소", aliases: ["도로명주소", "소재지"], example: ["서울특별시 광진구 자양로 117", "서울특별시 광진구 능동로 216"], note: "도로명주소. 시·도·시군구를 비우면 주소에서 채워요." },
  { key: "address_detail", header: "상세위치", aliases: ["상세주소"], example: ["지하 1층", "2층 공구도서관"], note: "" },
  { key: "sido", header: "시도", aliases: ["시·도"], example: ["", ""], note: "" },
  { key: "sigungu", header: "시군구", aliases: ["시·군·구"], example: ["", ""], note: "" },
  { key: "lat", header: "위도", example: ["37.5385", "37.5502"], note: "숫자 (지도 표시에 필요)" },
  { key: "lng", header: "경도", example: ["127.0823", "127.0742"], note: "숫자" },
  { key: "capacity", header: "수량", aliases: ["주차면수", "면수"], example: ["48", "5"], note: "주차장은 주차면수" },
  { key: "open_hours", header: "운영시간", example: ["매일 00:00~24:00", "평일 09:00~18:00"], note: "" },
  { key: "fee", header: "요금", example: ["10분 300원", "무료"], note: "'무료'라고 쓰면 무료로 표시돼요." },
  { key: "target", header: "이용대상", example: ["누구나", "광진구민"], note: "" },
  { key: "apply_method", header: "신청방법", example: ["현장 이용", "온라인 예약 후 방문 수령"], note: "" },
  { key: "booking_url", header: "예약주소", aliases: ["예약 URL", "URL", "홈페이지"], example: ["", "https://reserve.gwangjin.go.kr/tool/12"], note: "http:// 또는 https://로 시작" },
  { key: "provider", header: "운영기관", aliases: ["관리기관"], example: ["광진구시설관리공단", "광진구청 자치행정과"], note: "" },
  { key: "contact", header: "연락처", aliases: ["전화번호"], example: ["02-450-1234", "02-450-5678"], note: "기관 대표번호" },
  { key: "image_url", header: "사진주소", example: ["", ""], note: "http(s)로 시작하는 사진 주소" },
  { key: "description", header: "설명", example: ["24시간 운영, 높이 제한 2.1m", "1회 3일 대여"], note: "5000자 이내" },
];

const CATEGORY_BY_LABEL: Record<string, Category> = Object.fromEntries(
  CATEGORIES.flatMap((c) => [[c.label, c.value], [c.value, c.value], ...c.label.split("·").map((part) => [part, c.value])]),
);
// 자주 쓰는 다른 이름
Object.assign(CATEGORY_BY_LABEL, { 공간: "meeting", 강의실: "lecture", 강당: "lecture", 체육: "sports", 문화: "culture", 숙박: "culture", 교육: "education", 강좌: "education", 물품대여: "goods" });

const norm = (s: string) => s.replace(/[\s·_()]/g, "").toLowerCase();
const HEADER_MAP = new Map<string, keyof ImportRow>(
  IMPORT_COLUMNS.flatMap((c) => [c.header, ...(c.aliases ?? [])].map((h) => [norm(h), c.key] as const)),
);

// origin: 내보낸 파일의 '출처' 칸 (가져올 때 고른 등록 출처와 다르면 막는다)
export type ParsedRow = { row: ImportRow; errors: string[]; origin?: string };

// 내보내기 파일에만 있는 칸: 가져오기에는 쓰지 않지만 '알 수 없는 칸' 경고는 띄우지 않는다
const EXPORT_ONLY = new Set(["출처", "표출상태", "품질점수(%)", "비어 있는 항목", "마지막갱신", "갱신필요", "링크상태", "서로서로ID"].map(norm));

// 시트 한 장(첫 줄 = 칸 이름) → 검증한 행 목록
export function parseSheet(records: Record<string, unknown>[]): { rows: ParsedRow[]; unknownHeaders: string[] } {
  const headers = Object.keys(records[0] ?? {});
  const unknownHeaders = headers.filter((h) => !HEADER_MAP.has(norm(h)) && !EXPORT_ONLY.has(norm(h)));
  const originHeader = headers.find((h) => norm(h) === "출처");
  const rows: ParsedRow[] = [];
  records.forEach((rec, i) => {
    const raw: Record<string, string> = {};
    for (const [h, v] of Object.entries(rec)) {
      const key = HEADER_MAP.get(norm(h));
      if (key && v !== null && v !== undefined && String(v).trim() !== "") raw[key] = String(v).trim();
    }
    if (Object.keys(raw).length) {
      // 엑셀 행 번호 (1행은 칸 이름), 빈 줄은 건너뜀
      const parsed = toImportRow(raw, i + 2);
      const origin = originHeader ? String(rec[originHeader] ?? "").trim() : "";
      rows.push(origin ? { ...parsed, origin } : parsed);
    }
  });
  return { rows, unknownHeaders };
}

function toImportRow(raw: Record<string, string>, rowNo: number): ParsedRow {
  const errors: string[] = [];
  const category = CATEGORY_BY_LABEL[raw.category?.replace(/\s/g, "") ?? ""];
  if (!raw.name) errors.push("자원명이 비어 있어요");
  else if (raw.name.length < 2 || raw.name.length > 200) errors.push("자원명은 2~200자");
  if (!raw.category) errors.push("분류가 비어 있어요");
  else if (!category) errors.push(`알 수 없는 분류 '${raw.category}'`);

  const number = (k: string) => {
    if (raw[k] === undefined) return undefined;
    const n = Number(raw[k].replace(/,/g, ""));
    if (Number.isNaN(n)) errors.push(`${IMPORT_COLUMNS.find((c) => c.key === k)?.header}이(가) 숫자가 아니에요`);
    return Number.isNaN(n) ? undefined : n;
  };
  const lat = number("lat");
  const lng = number("lng");
  const capacity = number("capacity");
  if ((lat !== undefined || lng !== undefined) && !(lat! >= 33 && lat! <= 39 && lng! >= 124 && lng! <= 132)) errors.push("좌표가 우리나라 범위 밖 (위도 33~39, 경도 124~132)");
  if (capacity !== undefined && (capacity < 0 || !Number.isInteger(capacity))) errors.push("수량은 0 이상 정수");
  for (const k of ["booking_url", "image_url"] as const) {
    if (raw[k] && !/^https?:\/\/\S+$/i.test(raw[k])) errors.push(`${k === "booking_url" ? "예약주소" : "사진주소"}는 http(s)://로 시작해야 해요`);
  }
  if ((raw.description ?? "").length > 5000) errors.push("설명은 5000자 이내");

  const region = parseRegion(raw.address);
  const row: ImportRow = {
    ...(raw as Partial<ImportRow>),
    _row: rowNo,
    category: category ?? (raw.category as Category),
    name: raw.name ?? "",
    lat,
    lng,
    capacity: capacity !== undefined ? Math.round(capacity) : undefined,
    sido: raw.sido || region.sido || undefined,
    sigungu: raw.sigungu || region.sigungu || undefined,
    is_free: raw.fee ? /무료/.test(raw.fee) || undefined : undefined,
  };
  return { row, errors };
}

// 내보내기 칸 (가져오기 칸 + 관리용 칸)
export const EXPORT_COLUMNS: { key: string; header: string }[] = [
  { key: "source_label", header: "출처" },
  ...IMPORT_COLUMNS.map((c) => ({ key: c.key === "category" ? "category_label" : c.key, header: c.header })),
  { key: "status_label", header: "표출상태" },
  { key: "quality", header: "품질점수(%)" },
  { key: "missing", header: "비어 있는 항목" },
  { key: "last_refreshed", header: "마지막갱신" },
  { key: "stale_label", header: "갱신필요" },
  { key: "link_label", header: "링크상태" },
  { key: "id", header: "서로서로ID" },
];
