"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import AiSearch from "@/components/AiSearch";

function AskInner() {
  const params = useSearchParams();
  return <AiSearch initialQuery={params.get("q") ?? undefined} />;
}

// AI 검색: 자연어 질문 → 자연어 답변 + 예약 바로가기 카드
export default function AskPage() {
  return (
    <Suspense>
      <AskInner />
    </Suspense>
  );
}
