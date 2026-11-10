"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { categoryOf, SOURCE_LABEL } from "@/lib/categories";
import { listSubmissions, type SubmissionListItem } from "@/lib/gather";
import { logSearch, previewResources, type ResourcePreview } from "@/lib/resources";
import { StatusBadge } from "./gather/GatherBoard";
import { inputCls, PageHeader, primaryBtn } from "./ui";

const SHARE_PREVIEW = 12;

type Results = {
  q: string;
  share: { items: ResourcePreview[]; total: number } | null; // null: 불러오기 실패
  gather: { items: SubmissionListItem[]; total: number } | null;
};

function SearchInner() {
  const router = useRouter();
  const q = (useSearchParams().get("q") ?? "").trim();
  const [input, setInput] = useState(q);
  const [results, setResults] = useState<Results | null>(null);

  // 주소의 검색어가 바뀌면 (뒤로 가기 포함) 입력칸도 맞춘다
  const [prevQ, setPrevQ] = useState(q);
  if (prevQ !== q) {
    setPrevQ(q);
    setInput(q);
  }

  useEffect(() => {
    if (!q) return;
    let alive = true;
    Promise.all([
      previewResources(q, SHARE_PREVIEW).catch(() => null),
      listSubmissions({ q }).catch(() => null),
    ]).then(([share, gather]) => {
      if (!alive) return;
      setResults({ q, share, gather });
      logSearch({ query: q, result_count: (share?.total ?? 0) + (gather?.total ?? 0) });
    });
    return () => {
      alive = false;
    };
  }, [q]);

  const go = (keyword: string) => {
    const k = keyword.trim();
    if (k) router.push(`/search?q=${encodeURIComponent(k)}`);
  };
  const current = results?.q === q ? results : null; // 새 검색어를 불러오는 동안엔 이전 결과를 숨긴다

  return (
    <main className="flex-1 bg-gray-50">
      <PageHeader title="통합검색" badge="키워드" desc="자원 이름·주소 키워드로 나눔터 공유자원과 모음터 등록 자원을 한 번에 찾아요.">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            go(input);
          }}
          className="mt-5 flex max-w-3xl gap-2"
        >
          <input
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="예) 주차장, 회의실, 강남구, 유모차"
            aria-label="검색 키워드"
            className={`${inputCls} flex-1 py-3 text-base`}
          />
          <button className={`${primaryBtn} px-5`}>검색</button>
        </form>
      </PageHeader>

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-6">
        {!q ? (
          <p className="py-12 text-center text-sm text-gray-500">찾고 싶은 자원의 키워드를 입력하세요.</p>
        ) : !current ? (
          <p className="py-12 text-center text-sm text-gray-400">“{q}” 찾는 중…</p>
        ) : (
          <>
            <p className="text-sm text-gray-700">
              <strong className="text-gray-900">“{q}”</strong> 검색 결과 · 나눔터{" "}
              {current.share ? `${current.share.total.toLocaleString()}건` : "-"} · 모음터{" "}
              {current.gather ? `${current.gather.total.toLocaleString()}건` : "-"}
            </p>

            <ResultSection
              title="나눔터 공유자원"
              desc="지금 이용할 수 있는 공공·민간 공유자원"
              more={current.share && current.share.items.length > 0 ? { href: `/share?q=${encodeURIComponent(q)}`, label: "나눔터에서 모두 보기 (지도·예약 현황)" } : undefined}
              failed={!current.share}
              empty={current.share?.items.length === 0}
            >
              <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {current.share?.items.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`/share?q=${encodeURIComponent(r.name)}`}
                      className="block rounded-lg border border-gray-100 p-3 hover:border-primary-200 hover:bg-primary-50/40"
                    >
                      <span className="flex items-center gap-1.5 text-xs text-gray-500">
                        <span className="h-2 w-2 rounded-full" style={{ background: categoryOf(r.category).color }} />
                        {categoryOf(r.category).label} · {SOURCE_LABEL[r.source]}
                      </span>
                      <span className="mt-1 block truncate font-medium text-gray-900">{r.name}</span>
                      <span className="block truncate text-xs text-gray-500">
                        {[r.sido, r.sigungu].filter(Boolean).join(" ") || r.address || "-"}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </ResultSection>

            <ResultSection
              title="모음터 등록 자원"
              desc="기관·단체가 등록 신청한 자원 (검토·승인 진행 상태 포함)"
              more={current.gather && current.gather.total > 0 ? { href: "/gather", label: "모음터 게시판 보기" } : undefined}
              failed={!current.gather}
              empty={current.gather?.items.length === 0}
            >
              <ul className="divide-y divide-gray-100">
                {current.gather?.items.map((s) => (
                  <li key={s.id}>
                    <Link href={`/gather/${s.id}`} className="flex items-center gap-3 py-2.5 hover:bg-gray-50">
                      <StatusBadge status={s.status} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium text-gray-900">{s.name}</span>
                        <span className="block truncate text-xs text-gray-500">
                          {categoryOf(s.category).label} · {s.provider} · {s.region ?? "-"}
                        </span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </ResultSection>

            <p className="rounded-xl border border-dashed border-gray-300 bg-white p-4 text-sm text-gray-600">
              원하는 걸 못 찾았나요? 날짜·장소처럼 조건을 문장으로 물어보면 AI가 찾아 줘요.{" "}
              <Link href={`/ask?q=${encodeURIComponent(q)}`} className="font-semibold text-primary-700 hover:underline">
                “{q}” AI 검색으로 묻기 →
              </Link>
            </p>
          </>
        )}
      </div>
    </main>
  );
}

function ResultSection({
  title,
  desc,
  more,
  failed,
  empty,
  children,
}: {
  title: string;
  desc: string;
  more?: { href: string; label: string };
  failed: boolean;
  empty?: boolean;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2">
        <div>
          <h2 className="text-lg font-bold text-gray-900">{title}</h2>
          <p className="text-xs text-gray-500">{desc}</p>
        </div>
        {more && (
          <Link href={more.href} className="text-sm font-semibold text-primary-700 hover:underline">
            {more.label} →
          </Link>
        )}
      </div>
      {failed ? (
        <p className="py-6 text-center text-sm text-danger-700">결과를 불러오지 못했어요. 잠시 뒤 다시 검색해 주세요.</p>
      ) : empty ? (
        <p className="py-6 text-center text-sm text-gray-500">일치하는 자원이 없어요.</p>
      ) : (
        children
      )}
    </section>
  );
}

export default function UnifiedSearch() {
  return (
    <Suspense>
      <SearchInner />
    </Suspense>
  );
}
