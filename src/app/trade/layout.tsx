import { notFound } from "next/navigation";
import { TRADE_ENABLED } from "@/lib/features";

// 바꿈터를 끈 동안은 목록·글쓰기·글 보기 모두 '준비 중' 화면으로
export default function TradeLayout({ children }: { children: React.ReactNode }) {
  if (!TRADE_ENABLED) notFound();
  return children;
}
