"use client";

import { useParams } from "next/navigation";
import GatherDetail from "@/components/gather/GatherDetail";

export default function GatherDetailPage() {
  const { id } = useParams<{ id: string }>();
  return <GatherDetail id={id} />;
}
