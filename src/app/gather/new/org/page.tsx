import { Suspense } from "react";
import GatherForm from "@/components/gather/GatherForm";

// 주소의 ?category=(분류)를 읽는 화면이라 Suspense로 감싼다
export default function GatherNewOrgPage() {
  return (
    <Suspense>
      <GatherForm />
    </Suspense>
  );
}
