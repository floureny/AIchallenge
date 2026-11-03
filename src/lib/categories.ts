import type { Category, Source } from "./types";

// 색약 검증을 통과한 순서 고정 팔레트 (dataviz 기본 팔레트 1~7번). 색만으로 구분하지 않도록 항상 이름과 함께 표시
export const CATEGORIES: { value: Category; label: string; color: string; icon: string }[] = [
  { value: "parking", label: "주차장", color: "#2a78d6", icon: "🅿️" },
  { value: "meeting", label: "회의실", color: "#eb6834", icon: "💬" },
  { value: "lecture", label: "강의실·강당", color: "#1baf7a", icon: "🎤" },
  { value: "sports", label: "체육시설", color: "#eda100", icon: "⚽" },
  { value: "culture", label: "문화·숙박", color: "#e87ba4", icon: "🎭" },
  { value: "goods", label: "물품", color: "#008300", icon: "🧰" },
  { value: "education", label: "교육·강좌", color: "#6250d6", icon: "📚" },
  { value: "other", label: "기타", color: "#8a8a85", icon: "📦" },
];

export const categoryOf = (value: Category) =>
  CATEGORIES.find((c) => c.value === value) ?? CATEGORIES[CATEGORIES.length - 1];

export const SOURCE_LABEL: Record<Source, string> = {
  eshare: "공유누리",
  seoul: "서울시 공공예약",
  opendata: "공공데이터",
  private: "민간",
  local: "지자체 등록",
};

// 예약 버튼 문구 (원래 예약하는 곳으로 보낸다)
export const bookingLabel = (source: Source) =>
  source === "eshare" ? "공유누리에서 신청" : source === "seoul" ? "서울시 공공예약에서 신청" : "신청하기";

// 접수 상태 배지 색 (글자로도 상태를 적으므로 색만으로 구분하지 않는다)
export const applyStatusClass = (status: string) =>
  status === "접수중"
    ? "bg-success-100 text-success-700"
    : status === "예약마감"
      ? "bg-danger-50 text-danger-700"
      : "bg-gray-100 text-gray-600";

// 2026년 광주·전남 통합 반영 (scripts/lib/region.mjs와 같게 유지)
export const SIDO_LIST = [
  "서울특별시", "부산광역시", "대구광역시", "인천광역시", "대전광역시", "울산광역시",
  "세종특별자치시", "경기도", "강원특별자치도", "충청북도", "충청남도", "전북특별자치도",
  "전남광주통합특별시", "경상북도", "경상남도", "제주특별자치도",
];
