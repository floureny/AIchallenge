import { Suspense } from "react";
import GatherInbox from "@/components/admin/gather/GatherInbox";

// 로그인 확인 뒤 브라우저에서 그리는 화면이라 즉시 이동 검증에서 뺀다
export const instant = false;

// 주소의 분류(?mid=&sub=)를 읽는 화면이라 Suspense로 감싼다
export default function AdminGatherPage() {
  return (
    <Suspense>
      <GatherInbox />
    </Suspense>
  );
}
