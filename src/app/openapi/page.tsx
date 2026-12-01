import type { Metadata } from "next";
import OpenApiGuide from "@/components/openapi/OpenApiGuide";

export const metadata: Metadata = {
  title: "Open API | 서로서로",
  description: "서울시 체육시설 예약 서비스와 시간대별 예약 현황을 인증키로 받아 가는 API",
};

export default function OpenApiPage() {
  return <OpenApiGuide />;
}
