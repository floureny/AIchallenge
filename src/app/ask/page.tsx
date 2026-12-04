"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import AiSearch from "@/components/AiSearch";

function AskInner() {
  const params = useSearchParams();
  // ?engine=alt: 같은 질문을 두 번째 모델(서버의 LLM_ALT_* 설정)로 돌려 본다 (모델 교체 내부 테스트용)
  return <AiSearch initialQuery={params.get("q") ?? undefined} engine={params.get("engine") === "alt" ? "alt" : "main"} />;
}

// AI 검색: 자연어 질문 → 자연어 답변 + 예약 바로가기 카드
export default function AskPage() {
  return (
    <Suspense>
      <AskInner />
    </Suspense>
  );
}
