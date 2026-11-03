import BabyDonations from "@/components/admin/baby/BabyDonations";

// 로그인 확인 뒤 브라우저에서 그리는 화면이라 즉시 이동 검증에서 뺀다
export const instant = false;

export default function AdminBabyDonationsPage() {
  return <BabyDonations />;
}
