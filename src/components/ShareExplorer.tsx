"use client";

import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import Explorer from "./Explorer";
import { CATEGORIES } from "@/lib/categories";
import { TAXONOMY, type GroupKey } from "@/lib/taxonomy";
import type { Category } from "@/lib/types";

function ShareInner({ view }: { view: "list" | "map" }) {
  const params = useSearchParams();
  const category = params.get("category");
  const group = params.get("group");
  return (
    <Explorer
      view={view}
      initialQuery={params.get("q") ?? undefined}
      initialCategory={CATEGORIES.some((c) => c.value === category) ? (category as Category) : undefined}
      initialSub={params.get("sub") ?? undefined}
      initialGroup={TAXONOMY.some((g) => g.key === group) ? (group as GroupKey) : undefined}
    />
  );
}

// 나눔터 화면 (카드형 목록 / 지도). 헤더 아래 화면 전체를 쓴다
export default function ShareExplorer({ view }: { view: "list" | "map" }) {
  return (
    <main className="flex h-[calc(100dvh-5rem)] min-h-[560px] flex-col">{/* 5rem = 헤더(안내줄 1rem + 메뉴 3.5rem) */}
      <Suspense>
        <ShareInner view={view} />
      </Suspense>
    </main>
  );
}
