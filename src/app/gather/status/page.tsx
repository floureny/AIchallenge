import { Suspense } from "react";
import StatusView from "@/components/gather/StatusView";

// 주소의 접수번호를 읽는 화면이라 Suspense로 감싼다
export default function GatherStatusPage() {
  return (
    <Suspense>
      <StatusView />
    </Suspense>
  );
}
