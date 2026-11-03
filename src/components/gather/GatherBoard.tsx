"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { categoryOf } from "@/lib/categories";
import { formatDate } from "@/lib/format";
import {
  GATHER_PAGE_SIZE,
  getSubmissionStatus,
  listSubmissions,
  STATUS_BADGE,
  STATUS_STEPS,
  type SubmissionListItem,
  type SubmissionStatus,
} from "@/lib/gather";
import { photoUrl } from "@/lib/photos";
import { inputCls, PageHeader, Pagination, primaryBtn } from "../ui";

const STATUS_TABS: { value?: SubmissionStatus; label: string }[] = [
  { label: "전체" },
  { value: "submitted", label: "신청" },
  { value: "reviewing", label: "검토중" },
  { value: "published", label: "등록완료" },
  { value: "rejected", label: "반려" },
];

// 모음터: 등록 신청 게시판
export default function GatherBoard() {
  const [status, setStatus] = useState<SubmissionStatus | undefined>();
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: SubmissionListItem[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listSubmissions({ status, q: query, page })
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [status, query, page]);

  return (
    <main className="flex-1 bg-gray-50">
      <PageHeader
        title="모음터"
        badge="등록"
        desc="버리기 전에 나누는 입구예요. 쓰지 않는 육아용품을 맡기거나, 기관이 가진 주차장·공간·물품을 등록해 나눔터에서 이웃이 찾게 해요."
      >
        {/* 두 갈래: 주민의 물품 기부 / 기관의 자원 등록 */}
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border-2 border-primary-300 bg-primary-50/60 p-4">
            <p className="text-xs font-semibold text-primary-700">주민 · 개인</p>
            <h2 className="mt-0.5 text-lg font-bold text-gray-900">
              <span aria-hidden>👶</span> 육아용품 기부
            </h2>
            <p className="mt-1 text-sm text-gray-700">짧게 쓰고 남은 유모차·아기침대·보행기 등을 맡기면 검수·소독을 거쳐 광진구 대여 물품이 돼요.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/gather/donate" className={`${primaryBtn} px-4 py-2.5`}>
                기부 신청하기
              </Link>
              <Link href="/gather/donate/status" className="inline-flex items-center rounded-lg border border-primary-300 bg-white px-4 py-2.5 text-sm text-primary-800 hover:bg-primary-50">
                기부 진행 조회
              </Link>
            </div>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-4">
            <p className="text-xs font-semibold text-gray-500">기관 · 단체</p>
            <h2 className="mt-0.5 text-lg font-bold text-gray-900">
              <span aria-hidden>🏢</span> 기관 자원 등록
            </h2>
            <p className="mt-1 text-sm text-gray-700">아파트·교회·상가·기관의 비어 있는 주차장, 공간, 물품을 등록하면 검토·승인을 거쳐 나눔터에 표출돼요.</p>
            <Link href="/gather/new" className="mt-3 inline-flex items-center rounded-lg border border-gray-400 bg-white px-4 py-2.5 text-sm font-semibold text-gray-800 hover:bg-gray-50">
              ＋ 자원 등록 신청
            </Link>
          </div>
        </div>
        <p className="mt-5 text-sm font-semibold text-gray-800">기관 자원 등록 신청 게시판</p>
        <ol className="mt-2 flex flex-wrap items-center gap-1.5 text-sm text-gray-700">
          {STATUS_STEPS.map((s, i) => (
            <li key={s.value} className="flex items-center gap-1.5">
              <span className="rounded-md bg-gray-100 px-2.5 py-1">
                <b className="text-primary-600">{i + 1}</b> {s.label}
              </span>
              {i < STATUS_STEPS.length - 1 && <span aria-hidden className="text-gray-400">→</span>}
            </li>
          ))}
        </ol>
      </PageHeader>

      <div className="mx-auto grid max-w-6xl gap-6 px-4 py-6 md:px-6 lg:grid-cols-[1fr_300px]">
        <section className="rounded-2xl border border-gray-200 bg-white p-4 md:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" className="flex gap-1 overflow-x-auto">
              {STATUS_TABS.map((t) => (
                <button
                  key={t.label}
                  role="tab"
                  aria-selected={status === t.value}
                  onClick={() => {
                    setStatus(t.value);
                    setPage(1);
                  }}
                  className={`shrink-0 rounded-full px-3 py-1.5 text-sm ${
                    status === t.value ? "bg-primary-500 font-semibold text-white" : "text-gray-700 hover:bg-gray-100"
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                setQuery(q);
                setPage(1);
              }}
              className="flex w-full gap-2 sm:w-auto"
            >
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="자원명·관리주체·주소" className={`${inputCls} sm:w-56`} />
              <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">검색</button>
            </form>
          </div>

          <p className="mt-4 text-sm text-gray-600">
            총 <b className="text-gray-900">{(data?.total ?? 0).toLocaleString()}</b>건
          </p>

          {error && <p className="mt-3 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">목록을 불러오지 못했어요: {error}</p>}

          {/* 넓은 화면: 표 */}
          <table className="mt-2 hidden w-full text-sm md:table">
            <caption className="sr-only">모음터 등록 신청 목록</caption>
            <thead>
              <tr className="border-y-2 border-gray-800 text-gray-700">
                <th scope="col" className="w-16 py-2.5 font-semibold">번호</th>
                <th scope="col" className="w-28 font-semibold">분류</th>
                <th scope="col" className="text-left font-semibold">자원명</th>
                <th scope="col" className="w-36 font-semibold">지역</th>
                <th scope="col" className="w-24 font-semibold">신청일</th>
                <th scope="col" className="w-20 font-semibold">상태</th>
              </tr>
            </thead>
            <tbody>
              {data?.items.map((s) => (
                <tr key={s.id} className="border-b border-gray-200 hover:bg-gray-50">
                  <td className="py-3 text-center text-gray-500">{s.seq}</td>
                  <td className="text-center">
                    <span className="inline-flex items-center gap-1 text-gray-700">
                      <span className="h-2 w-2 rounded-full" style={{ background: categoryOf(s.category).color }} />
                      {categoryOf(s.category).label}
                    </span>
                  </td>
                  <td>
                    <Link href={`/gather/${s.id}`} className="font-medium text-gray-900 hover:text-primary-600 hover:underline">
                      {s.name}
                    </Link>
                    {s.photo && <span className="ml-1.5 text-xs text-gray-400" title="사진 첨부">📷</span>}
                    <span className="block text-xs text-gray-500">{s.provider}</span>
                  </td>
                  <td className="text-center text-gray-600">{s.region ?? "-"}</td>
                  <td className="text-center text-gray-600">{formatDate(s.created_at)}</td>
                  <td className="text-center">
                    <StatusBadge status={s.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {/* 휴대폰: 카드 목록 */}
          <ul className="mt-2 divide-y divide-gray-200 border-t-2 border-gray-800 md:hidden">
            {data?.items.map((s) => (
              <li key={s.id}>
                <Link href={`/gather/${s.id}`} className="flex gap-3 py-3">
                  {s.photo && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={photoUrl(s.photo)} alt="" className="h-16 w-16 shrink-0 rounded-lg object-cover" />
                  )}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 text-xs text-gray-500">
                      <StatusBadge status={s.status} />
                      {categoryOf(s.category).label} · {s.region ?? "-"}
                    </div>
                    <p className="mt-1 truncate font-medium text-gray-900">{s.name}</p>
                    <p className="text-xs text-gray-500">
                      {s.provider} · {formatDate(s.created_at)}
                    </p>
                  </div>
                </Link>
              </li>
            ))}
          </ul>

          {data && data.items.length === 0 && (
            <p className="py-12 text-center text-sm text-gray-500">
              {query || status ? "조건에 맞는 신청이 없어요." : "아직 등록 신청이 없어요. 첫 번째로 신청해 보세요!"}
            </p>
          )}
          {!data && !error && <p className="py-12 text-center text-sm text-gray-400">불러오는 중…</p>}

          <Pagination page={page} total={data?.total ?? 0} size={GATHER_PAGE_SIZE} onChange={setPage} />
        </section>

        <aside className="space-y-4">
          <StatusLookup />
          <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-600">
            <h2 className="font-bold text-gray-900">누가 등록할 수 있나요?</h2>
            <p className="mt-2">
              아파트 관리사무소, 교회, 상가, 학교, 기관처럼 <strong>자원을 관리하는 기관·단체</strong>가 신청해요. 개인 명의
              등록은 받지 않아요.
            </p>
            <p className="mt-2 text-xs text-gray-500">게시판에는 연락처와 접수번호가 공개되지 않아요.</p>
          </div>
          <div className="rounded-2xl border border-dashed border-gray-300 p-5 text-sm text-gray-500">
            <h2 className="font-bold text-gray-700">지자체 담당자용 (준비 중)</h2>
            <p className="mt-2">엑셀 일괄 등록·내보내기와 신청 검토·승인은 관리자 화면에서 제공할 예정이에요.</p>
            <Link href="/admin" className="mt-2 inline-block text-primary-600 hover:underline">
              관리자 화면 (미완성) →
            </Link>
          </div>
        </aside>
      </div>
    </main>
  );
}

export function StatusBadge({ status }: { status: SubmissionStatus }) {
  const b = STATUS_BADGE[status];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${b.cls}`}>{b.label}</span>;
}

function StatusLookup() {
  const [no, setNo] = useState("");
  const [result, setResult] = useState<Awaited<ReturnType<typeof getSubmissionStatus>> | undefined>();
  const [loading, setLoading] = useState(false);

  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <h2 className="font-bold text-gray-900">내 신청 진행 조회</h2>
      <p className="mt-1 text-xs text-gray-500">신청할 때 받은 접수번호로 확인해요.</p>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!no.trim()) return;
          setLoading(true);
          setResult(await getSubmissionStatus(no).catch(() => null));
          setLoading(false);
        }}
        className="mt-3 flex gap-2"
      >
        <input
          value={no}
          onChange={(e) => setNo(e.target.value.toUpperCase())}
          placeholder="접수번호 8자리"
          maxLength={8}
          aria-label="접수번호"
          className={`${inputCls} font-mono uppercase`}
        />
        <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">조회</button>
      </form>
      {loading && <p className="mt-3 text-sm text-gray-500">조회 중…</p>}
      {!loading && result === null && <p className="mt-3 text-sm text-danger-600">해당 접수번호를 찾을 수 없어요.</p>}
      {!loading && result && (
        <div className="mt-3 text-sm">
          <p className="font-medium text-gray-900">{result.name}</p>
          <p className="text-xs text-gray-500">접수일 {formatDate(result.created_at)}</p>
          {result.status === "rejected" ? (
            <p className="mt-2 rounded-lg bg-danger-50 p-2 text-danger-700">반려되었어요{result.review_note ? `: ${result.review_note}` : "."}</p>
          ) : (
            <ol className="mt-2 space-y-1">
              {STATUS_STEPS.map((s, i) => {
                const done = i <= STATUS_STEPS.findIndex((x) => x.value === result.status);
                return (
                  <li key={s.value} className={done ? "font-medium text-primary-700" : "text-gray-400"}>
                    {done ? "✓" : "○"} {s.label}
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      )}
    </div>
  );
}
