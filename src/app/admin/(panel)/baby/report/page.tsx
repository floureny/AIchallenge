import BabyReport from "@/components/admin/baby/BabyReport";

// 로그인 확인 뒤 브라우저에서 그리는 화면이라 즉시 이동 검증에서 뺀다
export const instant = false;

export default function AdminBabyReportPage() {
  return <BabyReport />;
}
