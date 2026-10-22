"use client";

import { useParams } from "next/navigation";
import { Suspense } from "react";
import GatherDetail from "@/components/gather/GatherDetail";

function GatherDetailInner() {
  const { id } = useParams<{ id: string }>();
  return <GatherDetail id={id} />;
}

export default function GatherDetailPage() {
  return (
    <Suspense>
      <GatherDetailInner />
    </Suspense>
  );
}
