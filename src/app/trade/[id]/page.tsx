"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import TradeDetail from "@/components/trade/TradeDetail";

function TradeDetailInner() {
  const { id } = useParams<{ id: string }>();
  return <TradeDetail id={id} />;
}

export default function TradeDetailPage() {
  return (
    <Suspense>
      <TradeDetailInner />
    </Suspense>
  );
}
