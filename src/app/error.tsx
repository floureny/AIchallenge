"use client";

import ComingSoon from "@/components/ComingSoon";

// 화면을 불러오다 오류가 나면 빈 화면 대신 안내를 보여 준다
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <ComingSoon
      title="화면을 불러오지 못했어요"
      description="일시적인 오류이거나 아직 미완성인 기능입니다. 잠시 후 다시 시도해 주세요."
      action={
        <button onClick={reset} className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
          다시 시도
        </button>
      }
    />
  );
}
