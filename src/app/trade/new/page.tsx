import { Suspense } from "react";
import TradeForm from "@/components/trade/TradeForm";

// 주소로 넘어온 미리 채울 내용(kind·title 등)을 읽어서 Suspense로 감싼다
export default function TradeNewPage() {
  return (
    <Suspense>
      <TradeForm />
    </Suspense>
  );
}
