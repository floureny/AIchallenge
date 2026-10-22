"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Explorer from "@/components/Explorer";
import { CATEGORIES } from "@/lib/categories";
import type { Category } from "@/lib/types";

function ShareInner() {
  const params = useSearchParams();
  const category = params.get("category");
  return (
    <Explorer
      initialQuery={params.get("q") ?? undefined}
      initialCategory={CATEGORIES.some((c) => c.value === category) ? (category as Category) : undefined}
    />
  );
}

// 나눔터: 공유자원 찾기 (헤더 아래 화면 전체를 쓴다)
export default function SharePage() {
  return (
    <main className="flex h-[calc(100dvh-5rem)] min-h-[560px] flex-col">{/* 5rem = 헤더(안내줄 1rem + 메뉴 3.5rem) */}
      <Suspense>
        <ShareInner />
      </Suspense>
    </main>
  );
}
