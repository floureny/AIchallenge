"use client";

import { useParams } from "next/navigation";
import TradeDetail from "@/components/trade/TradeDetail";

export default function TradeDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <TradeDetail id={id} />;
}
