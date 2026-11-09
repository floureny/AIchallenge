"use client";

// 모음터 접수 한 건: 접수 경로(기관·기부·개인 물품)에 맞는 상세·처리 화면을 그린다
import Link from "next/link";
import { useParams } from "next/navigation";
import { KIND_LABEL, type GatherKind } from "@/lib/admin/gather";
import ApplicationDetail from "../ApplicationDetail";
import DonationDetail from "../baby/DonationDetail";
import GoodsDetailById from "../baby/GoodsDetail";
import { AdminPage, smallBtn } from "../ui";

export default function GatherItemDetail() {
  const { kind, id } = useParams<{ kind: GatherKind; id: string }>();

  // 기관 신청은 자원 등록 초안까지 있는 넓은 화면을 그대로 쓴다
  if (kind === "org") return <ApplicationDetail id={id} />;

  const back = (
    <Link href={kind === "donation" ? "/admin/gather?mid=goods&sub=baby" : "/admin/gather?mid=goods"} className={smallBtn}>
      ← 접수함
    </Link>
  );
  return (
    <AdminPage title={KIND_LABEL[kind] ?? "접수 상세"} desc={kind === "donation" ? "현장 작업자가 검수·소독을 마치면 담당자가 최종 승인해 대여 물품으로 편입해요." : "반입 확인 → 검수 → 승인 → 나눔터 등록 순서로 한 단계씩 넘겨요."} action={back}>
      <div className="max-w-2xl">{kind === "donation" ? <DonationDetail id={id} onDone={() => {}} /> : <GoodsDetailById id={id} />}</div>
    </AdminPage>
  );
}
