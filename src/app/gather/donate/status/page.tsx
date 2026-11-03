import { Suspense } from "react";
import DonationStatusView from "@/components/baby/DonationStatusView";

// 주소의 번호·거점을 읽는 화면이라 Suspense로 감싼다
export default function GatherDonateStatusPage() {
  return (
    <Suspense>
      <DonationStatusView />
    </Suspense>
  );
}
