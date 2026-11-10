"use client";

// 모음터 첫 화면: 나눔터와 같은 분류(중분류 공간·물품·교육·강좌 → 소분류)에서 바로 신청서로 간다.
// 신청 게시판은 두지 않는다 (신청 기관·반려 내역이 드러나지 않게). 나눔터에 공개된 자원만 카드로 보여 준다.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { categoryOf } from "@/lib/categories";
import { REGISTER_STEPS, STATUS_BADGE, type SubmissionStatus } from "@/lib/gather";
import { PERSONAL_CATEGORIES } from "@/lib/personal-items";
import { supabase } from "@/lib/supabase";
import { gatherHref, TAXONOMY } from "@/lib/taxonomy";
import type { Category } from "@/lib/types";
import { inputCls, PageHeader } from "../ui";

type Recent = { id: string; name: string; category: Category; sub: string | null; source: string; address: string | null; sido: string | null; sigungu: string | null };
type Depot = { id: string; name: string; address: string; open_hours: string; contact: string };

// 경로별로 같은 5단계를 주민이 할 일로 풀어 쓴다 (진행 조회 화면의 단계와 같다)
const STEP_GUIDE: { path: string; who: string; steps: string[] }[] = [
  { path: "물품", who: "주민 누구나", steps: ["온라인으로 신청", "14일 안에 거점에 맡기기 (방문 수거 가능)", "현장 작업자가 상태 확인", "담당자 승인", "나눔터에 공개"] },
  { path: "공간·교육·강좌", who: "기관·단체", steps: ["온라인으로 신청", "담당자 접수", "운영 정보·현장 확인", "담당자 승인", "나눔터에 공개"] },
];

export default function GatherBoard() {
  const [recent, setRecent] = useState<Recent[] | null>(null);
  const [depots, setDepots] = useState<Depot[] | null>(null);

  useEffect(() => {
    supabase.rpc("recent_gather_resources", { p_limit: 6 }).then(({ data }) => setRecent((data ?? []) as Recent[]));
    supabase.from("baby_depots").select("id,name,address,open_hours,contact").order("sort").then(({ data }) => setDepots((data ?? []) as Depot[]));
  }, []);

  return (
    <main className="flex-1 bg-gray-50">
      <PageHeader title="모음터" desc="안 쓰는 물건과 비어 있는 공간을 등록해 나눔터에서 이웃과 함께 써요. 등록할 자원의 종류를 골라 주세요." />

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-6 md:px-6">
        {/* 중분류 → 소분류: 나눔터와 같은 분류 */}
        <div className="grid gap-4 lg:grid-cols-3">
          {TAXONOMY.map((g) => (
            <section key={g.key} aria-labelledby={`g-${g.key}`} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-start justify-between gap-2">
                <h2 id={`g-${g.key}`} className="text-xl font-bold text-gray-900">
                  <span aria-hidden>{g.icon}</span> {g.label}
                </h2>
                <span className="shrink-0 rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-700">{g.who}</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">{g.gather}</p>
              <ul className={`mt-4 grid flex-1 content-start gap-2 ${g.items.length > 1 ? "grid-cols-2" : "grid-cols-1"}`}>
                {g.items.map((i) => (
                  <li key={i.key}>
                    <Link href={gatherHref(g, i)} className="flex items-center gap-2 rounded-xl border border-gray-200 px-3 py-2.5 text-sm hover:border-primary-500 hover:bg-primary-50">
                      <span aria-hidden className="text-xl">
                        {i.icon}
                      </span>
                      <span className="min-w-0">
                        <span className="block font-semibold text-gray-900">{i.label}</span>
                        <span className="block truncate text-xs text-gray-500">{i.desc}</span>
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
              <Link href={gatherHref(g)} className="mt-4 text-sm font-semibold text-primary-700 hover:underline">
                {g.label} 등록 신청 →
              </Link>
              {g.key === "goods" && (
                <Link href="/gather/new/org?category=goods" className="mt-1 text-xs text-gray-500 hover:underline">
                  기관·단체가 물품을 등록하나요? 기관 신청서로 →
                </Link>
              )}
            </section>
          ))}
        </div>

        {/* 진행 절차 */}
        <section id="steps" aria-labelledby="steps-h" className="scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-5">
          <h2 id="steps-h" className="text-lg font-bold text-gray-900">
            진행 절차
          </h2>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
            <p className="text-sm text-gray-600">신청하면 받는 접수번호로 지금 어느 단계인지 조회할 수 있어요.</p>
            <div className="w-full max-w-md">
              <StatusLookup />
            </div>
          </div>
          <div className="mt-4 overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <caption className="sr-only">자원 종류별 진행 절차</caption>
              <thead>
                <tr className="border-y-2 border-gray-800 text-gray-700">
                  <th scope="col" className="w-32 py-2 text-left font-semibold">
                    종류
                  </th>
                  {REGISTER_STEPS.map((s, i) => (
                    <th key={s.label} scope="col" className="font-semibold">
                      <span className="text-primary-600">{i + 1}</span> {s.label}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {STEP_GUIDE.map((r) => (
                  <tr key={r.path} className="border-b border-gray-200">
                    <th scope="row" className="py-3 text-left font-semibold text-gray-900">
                      {r.path}
                      <span className="block text-xs font-normal text-gray-500">{r.who}</span>
                    </th>
                    {r.steps.map((s) => (
                      <td key={s} className="px-1 text-center text-gray-700">
                        {s}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        {/* 나눔터에 공개된 모음터 자원 */}
        <section aria-labelledby="recent-h">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 id="recent-h" className="text-lg font-bold text-gray-900">
              최근 나눔터에 공개된 자원
            </h2>
            <Link href="/share" className="text-sm font-semibold text-primary-700 hover:underline">
              나눔터에서 보기 →
            </Link>
          </div>
          {recent === null ? (
            <p className="text-sm text-gray-400">불러오는 중…</p>
          ) : recent.length === 0 ? (
            <p className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">아직 공개된 자원이 없어요. 첫 번째로 나눠 주세요!</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((r) => {
                const sub = r.category === "goods" ? PERSONAL_CATEGORIES.find((c) => c.code === r.sub) : null;
                return (
                  <li key={r.id}>
                    <Link href={`/share?q=${encodeURIComponent(r.name.replace(/^\[나눔\]\s*/, "").split(" · ")[0])}`} className="block rounded-xl border border-gray-200 bg-white p-4 hover:border-primary-300">
                      <span className="text-xs text-gray-500">
                        {sub ? `${sub.icon} 물품 · ${sub.label}` : `${categoryOf(r.category).icon} ${categoryOf(r.category).label}`}
                      </span>
                      <span className="mt-1 block truncate font-semibold text-gray-900">{r.name.replace(/^\[나눔\]\s*/, "")}</span>
                      <span className="block truncate text-xs text-gray-500">{[r.sido, r.sigungu].filter(Boolean).join(" ") || r.address}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <div className="grid gap-4 lg:grid-cols-2">
          {/* 맡기는 곳 */}
          <section id="depots" aria-labelledby="depots-h" className="scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-5">
            <h2 id="depots-h" className="text-lg font-bold text-gray-900">
              📍 물품 맡기는 곳
            </h2>
            <p className="mt-1 text-sm text-gray-600">신청 후 14일 안에 가까운 거점으로 가져다주세요. 부피가 크면 신청할 때 방문 수거를 고르면 돼요.</p>
            <ul className="mt-3 divide-y divide-gray-100">
              {(depots ?? []).map((d) => (
                <li key={d.id} className="py-2.5 text-sm">
                  <span className="font-semibold text-gray-900">{d.name}</span>
                  <span className="block text-gray-600">
                    {d.address} · {d.open_hours} · {d.contact}
                  </span>
                </li>
              ))}
              {depots === null && <li className="py-2.5 text-sm text-gray-400">불러오는 중…</li>}
            </ul>
          </section>

          {/* 받지 않는 물품 */}
          <section id="rules" aria-labelledby="rules-h" className="scroll-mt-24 rounded-2xl border border-gray-200 bg-white p-5">
            <h2 id="rules-h" className="text-lg font-bold text-gray-900">
              ⚠️ 받지 않는 물품
            </h2>
            <p className="mt-1 text-sm text-gray-600">이웃이 안전하게 쓸 수 있도록 아래 물품은 받지 않아요.</p>
            <div className="mt-3 space-y-1.5">
              {PERSONAL_CATEGORIES.map((c) => (
                <details key={c.code} className="rounded-lg border border-gray-200 px-3 py-2 text-sm">
                  <summary className="cursor-pointer font-semibold text-gray-800">
                    <span aria-hidden>{c.icon}</span> {c.label}
                  </summary>
                  <ul className="mt-1.5 list-disc space-y-0.5 pl-5 text-gray-600">
                    {c.excluded.map((x) => (
                      <li key={x}>{x}</li>
                    ))}
                  </ul>
                </details>
              ))}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}

export function StatusBadge({ status }: { status: SubmissionStatus }) {
  const b = STATUS_BADGE[status];
  return <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${b.cls}`}>{b.label}</span>;
}

// 접수번호를 넣으면 통합 조회 화면으로 간다 (물품·공간·교육 공통)
function StatusLookup() {
  const router = useRouter();
  const [no, setNo] = useState("");

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (no.trim()) router.push(`/gather/status?no=${encodeURIComponent(no.trim())}`);
      }}
      className="flex items-center gap-2 rounded-xl border border-gray-200 bg-gray-50 p-2"
    >
      <span className="shrink-0 pl-2 text-sm font-semibold text-gray-700">이미 신청하셨나요?</span>
      <input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="접수번호" maxLength={12} aria-label="접수번호" className={`${inputCls} min-w-0 flex-1 font-mono uppercase`} />
      <button className="shrink-0 rounded-lg bg-gray-800 px-4 py-2 text-sm text-white hover:bg-gray-900">진행 조회</button>
    </form>
  );
}
