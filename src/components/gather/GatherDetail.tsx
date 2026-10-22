"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { categoryOf } from "@/lib/categories";
import { formatDate } from "@/lib/format";
import { getSubmission, STATUS_STEPS, type SubmissionDetail } from "@/lib/gather";
import ComingSoon from "../ComingSoon";
import { PhotoGallery } from "../PhotoUploader";
import { Breadcrumb, secondaryBtn } from "../ui";
import { StatusBadge } from "./GatherBoard";

// 모음터: 신청 상세 (연락처는 승인·표출 후 나눔터에서 공개)
export default function GatherDetail({ id }: { id: string }) {
  const [item, setItem] = useState<SubmissionDetail | null | undefined>();

  useEffect(() => {
    getSubmission(id).then(setItem).catch(() => setItem(null));
  }, [id]);

  if (item === null) return <ComingSoon title="신청을 찾을 수 없어요" description="삭제되었거나 주소가 잘못되었어요." />;
  if (!item) return <main className="flex-1 p-10 text-center text-gray-400">불러오는 중…</main>;

  const cat = categoryOf(item.category);
  const stepIdx = STATUS_STEPS.findIndex((s) => s.value === item.status);
  const rows: [string, string | number | null][] = [
    ["주소", [item.address, item.address_detail].filter(Boolean).join(" · ")],
    [item.category === "parking" ? "개방 주차면수" : "수량", item.capacity],
    ["개방 시간", item.open_hours],
    ["요금", item.fee],
    ["이용 대상", item.target],
    ["이용 신청 방법", item.apply_method],
    ["관리주체", [item.provider, item.provider_type && `(${item.provider_type})`].filter(Boolean).join(" ")],
  ];

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <article className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { label: `${item.seq}번 신청` }]} />

        <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-6">
          <header className="border-b-2 border-gray-800 pb-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-gray-600">
              <StatusBadge status={item.status} />
              <span className="inline-flex items-center gap-1">
                <span className="h-2 w-2 rounded-full" style={{ background: cat.color }} />
                {cat.label}
              </span>
              <span>· 신청일 {formatDate(item.created_at)}</span>
            </div>
            <h1 className="mt-2 text-2xl font-bold text-gray-900">{item.name}</h1>
          </header>

          {/* 진행 단계 */}
          {item.status === "rejected" ? (
            <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">
              반려되었어요{item.review_note ? `: ${item.review_note}` : "."}
            </p>
          ) : (
            <ol className="mt-4 grid grid-cols-4 gap-1.5 text-center text-xs sm:text-sm">
              {STATUS_STEPS.map((s, i) => (
                <li
                  key={s.value}
                  className={`rounded-lg py-2 ${i <= stepIdx ? "bg-primary-500 font-semibold text-white" : "bg-gray-100 text-gray-500"}`}
                >
                  {i + 1}. {s.label}
                </li>
              ))}
            </ol>
          )}

          {item.photos.length > 0 && (
            <div className="mt-6">
              <PhotoGallery paths={item.photos} alt={item.name} />
            </div>
          )}

          <dl className="mt-6 divide-y divide-gray-200 border-y border-gray-200 text-sm">
            {rows
              .filter(([, v]) => v !== null && v !== "")
              .map(([k, v]) => (
                <div key={k} className="grid grid-cols-[7rem_1fr] gap-3 py-3">
                  <dt className="font-medium text-gray-600">{k}</dt>
                  <dd className="text-gray-900">{v}</dd>
                </div>
              ))}
          </dl>

          {item.description && <p className="mt-6 whitespace-pre-line text-gray-800">{item.description}</p>}

          {item.status !== "rejected" && item.review_note && (
            <p className="mt-6 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">검토 의견: {item.review_note}</p>
          )}

          <p className="mt-6 text-xs text-gray-500">기관 연락처는 승인·등록 후 나눔터에서 공개돼요.</p>
        </div>

        <div className="mt-4 flex justify-between">
          <Link href="/gather" className={secondaryBtn}>
            ← 목록
          </Link>
          {item.status === "published" && (
            <Link href={`/share?q=${encodeURIComponent(item.name)}`} className={secondaryBtn}>
              나눔터에서 보기 →
            </Link>
          )}
        </div>
      </article>
    </main>
  );
}
