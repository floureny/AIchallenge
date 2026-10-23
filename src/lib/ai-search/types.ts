// AI 검색 화면 ↔ /api/ask 사이에 주고받는 자료 (브라우저·서버 공용)
import type { Resource, UserLocation } from "../types";

export type AskTurn = { role: "user" | "assistant"; content: string };

export type AskRequest = {
  question: string;
  history?: AskTurn[]; // 앞선 질문·답변 (후속 질문용)
  location?: Pick<UserLocation, "lat" | "lng" | "method" | "label"> | null;
};

// 추천 카드: 자원 정보 + AI가 고른 이유 + 공유누리 실시간 상세에서 확인한 상태
export type Recommendation = {
  resource: Resource;
  reason: string; // 왜 추천했는지 (예: 토요일 08~18시 개방, 2km)
  tip: string | null; // 예약 팁 (예: 이용일 30일 전부터 신청 가능)
  bookable: boolean | null; // 공유누리 '신청 가능' 표시 (null: 확인 불가)
  free: boolean | null;
};

// 서버 → 브라우저 스트림 (한 줄에 JSON 하나)
export type AskEvent =
  | { type: "status"; text: string } // 진행 상황 (예: "송파구에서 풋살장 찾는 중")
  | { type: "text"; delta: string } // 답변 글자
  | { type: "cards"; items: Recommendation[] }
  | { type: "error"; message: string }
  | { type: "done"; usage?: { rounds: number; input_tokens: number; output_tokens: number; usd: number } }; // usage는 개발 환경에서만
