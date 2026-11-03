import { Suspense } from "react";
import RentalPage from "@/components/baby/RentalPage";

// 주소의 번호·거점을 읽는 화면이라 Suspense로 감싼다
export default function ShareRentPage() {
  return (
    <Suspense>
      <RentalPage />
    </Suspense>
  );
}
