// 모음터 개인 등록 품목. typeCode가 있으면 육아용품 대여 물품(baby_donations), 없으면 개인 물품(personal_goods)으로 접수한다.
export type PersonalItem = { name: string; typeCode?: string; custom?: boolean };
export type PersonalCategory = { code: string; label: string; icon: string; items: PersonalItem[]; excluded: string[] };

// 개인 물품 진행 상태 → 등록 절차 칸. 반려·만료는 칸 대신 안내를 보여 준다
export type GoodsStatus = "submitted" | "received" | "inspecting" | "approved" | "published" | "rejected" | "expired";
const GOODS_STEP: Record<GoodsStatus, number> = { submitted: 0, received: 1, inspecting: 2, approved: 3, published: 4, rejected: 0, expired: 0 };
export const goodsStep = (status: GoodsStatus) => GOODS_STEP[status];
export const GOODS_STATUS: Record<GoodsStatus, { label: string; cls: string }> = {
  submitted: { label: "반입 대기", cls: "bg-gray-100 text-gray-700" },
  received: { label: "접수", cls: "bg-secondary-50 text-secondary-700" },
  inspecting: { label: "검수중", cls: "bg-secondary-50 text-secondary-700" },
  approved: { label: "승인", cls: "bg-primary-50 text-primary-700" },
  published: { label: "등록완료", cls: "bg-success-50 text-success-700" },
  rejected: { label: "반려", cls: "bg-danger-50 text-danger-700" },
  expired: { label: "기한 만료", cls: "bg-gray-100 text-gray-700" },
};

const OTHER: PersonalItem = { name: "기타", custom: true };

export const PERSONAL_CATEGORIES: PersonalCategory[] = [
  {
    code: "baby",
    label: "육아용품",
    icon: "👶",
    // typeCode가 있는 품목은 육아용품 대여 품목(baby_item_types)과 같다 → 기부로 접수돼 대여 물품이 된다
    items: [
      { name: "유모차", typeCode: "STR" },
      { name: "카시트", typeCode: "CST" },
      { name: "아기침대", typeCode: "BED" },
      { name: "보행기", typeCode: "WLK" },
      { name: "바운서", typeCode: "BNC" },
      { name: "아기식탁의자", typeCode: "CHR" },
      { name: "아기띠", typeCode: "CRR" },
      { name: "장난감" },
      { name: "아기 욕조" },
      OTHER,
    ],
    excluded: [
      "젖병·젖꼭지·유축기 부품처럼 입이나 몸에 직접 닿는 소모품",
      "사고 이력이 있거나 제조사 권장 사용기간이 지난 카시트",
      "리콜 대상 제품, 주요 부품이 없는 물품",
    ],
  },
  {
    code: "clothes",
    label: "의류",
    icon: "👕",
    items: [{ name: "정장", typeCode: "SUT" }, { name: "교복", typeCode: "UNI" }, { name: "아동복" }, OTHER],
    excluded: ["속옷·양말·수영복처럼 몸에 직접 닿는 의류", "찢어짐·심한 얼룩·냄새가 있는 옷", "세탁하지 않은 옷"],
  },
  {
    code: "books",
    label: "도서",
    icon: "📚",
    items: [{ name: "아동도서 전집", typeCode: "BKS" }, { name: "아동도서" }, { name: "학습서" }, { name: "일반도서" }, { name: "만화책" }, OTHER],
    excluded: ["필기·낙서가 많은 문제집과 학습서", "찢어지거나 곰팡이가 핀 책", "오래되어 내용이 바뀐 수험서·법령집", "잡지·전단·불법 복제물"],
  },
  {
    code: "tools",
    label: "공구·생활용품",
    icon: "🧰",
    items: [{ name: "전동드릴", typeCode: "DRL" }, { name: "사다리", typeCode: "LDR" }, { name: "이사·파티용품" }, OTHER],
    excluded: ["전선 피복이 벗겨졌거나 작동하지 않는 전동 공구", "휘거나 금이 간 사다리", "페인트·접착제·연료처럼 위험하거나 쓰다 남은 소모품"],
  },
  {
    code: "camping",
    label: "캠핑·레저",
    icon: "⛺",
    items: [{ name: "텐트", typeCode: "TNT" }, { name: "캠핑 의자", typeCode: "CCH" }, { name: "아이스박스", typeCode: "ICE" }, OTHER],
    excluded: ["폴대가 부러졌거나 방수천이 찢어진 텐트", "가스통·연료 등 인화성 물품", "구명조끼·헬멧 등 안전 인증이 없거나 손상된 보호 장비"],
  },
  {
    code: "other",
    label: "기타",
    icon: "📦",
    items: [{ name: "보드게임", typeCode: "BGM" }, { name: "재봉틀", typeCode: "SEW" }, OTHER],
    excluded: ["식품·의약품·화장품", "무기류, 위험물, 불법 물품", "파손되어 쓸 수 없는 물품"],
  },
];
