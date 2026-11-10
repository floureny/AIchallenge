// AI 검색 화면 ↔ /api/ask 사이에 주고받는 자료 (브라우저·서버 공용)
import type { Resource, UserLocation } from "../types";

export type AskTurn = { role: "user" | "assistant"; content: string };

export type AskRequest = {
  question: string;
  history?: AskTurn[]; // 앞선 질문·답변 (후속 질문용)
  location?: Pick<UserLocation, "lat" | "lng" | "method" | "label"> | null;
  engine?: "main" | "alt"; // 두 번째 모델로 돌려 보기 (서버에 LLM_ALT_* 설정이 있을 때만)
};

// 추천 카드: 자원 정보 + AI가 고른 이유 + 공유누리 실시간 상세에서 확인한 상태
export type Recommendation = {
  resource: Resource;
  reason: string; // 왜 추천했는지 (예: 토요일 08~18시 개방, 2km)
  tip: string | null; // 예약 팁 (예: 이용일 30일 전부터 신청 가능)
  bookable: boolean | null; // 공유누리 '신청 가능' 표시 (null: 확인 불가)
  free: boolean | null;
  slotDate: string | null; // 서울시 체육시설: 카드에 시간 막대로 보여 줄 날짜 (YYYY-MM-DD)
};

// 서버 → 브라우저 스트림 (한 줄에 JSON 하나)
export type AskEvent =
  | { type: "status"; text: string } // 진행 상황 (예: "송파구에서 풋살장 찾는 중")
  | { type: "text"; delta: string } // 답변 글자
  | { type: "cards"; items: Recommendation[] }
  | { type: "followups"; items: string[] } // 이어서 물어볼 질문 예시 (누르면 바로 질문)
  | { type: "actions"; items: { label: string; href: string }[] } // 답변 아래 바로 가기 버튼 (예: 바꿈터 '구해요' 글쓰기)
  | { type: "error"; message: string }
  | { type: "done"; model?: string; usage?: { rounds: number; input_tokens: number; output_tokens: number; usd: number } }; // usage는 개발 환경에서만
