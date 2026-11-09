import { Suspense } from "react";
import DonationForm from "@/components/baby/DonationForm";

// 주소의 ?category=(분류)를 읽는 화면이라 Suspense로 감싼다
export default function GatherNewPersonalPage() {
  return (
    <Suspense>
      <DonationForm />
    </Suspense>
  );
}
