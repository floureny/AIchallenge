import ComingSoon from "@/components/ComingSoon";

export default function AdminPage() {
  return (
    <ComingSoon
      title="관리자 화면은 준비 중입니다"
      description="지자체 담당자용 화면은 아직 미완성입니다. 아래 기능이 들어갈 예정이에요."
      planned={[
        "관리자 계정 로그인",
        "모음터 신청 검토 → 승인 → 등록(표출), 반려 사유 기록",
        "엑셀 일괄 가져오기(import)·내보내기(export)",
        "등록 자원 수정·갱신 관리",
        "검색 수요 리포트",
      ]}
    />
  );
}
