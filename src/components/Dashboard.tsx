"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { TRADE_ENABLED } from "@/lib/features";
import OpenApiSection from "./openapi/OpenApiSection";

// 시연 데이터가 있는 질문 (서울 광진구). 카시트는 대여 물품이 없어 '재고 없음 → 대안 안내' 장면이 나온다
const EXAMPLES = [
  "이번 주 토요일 서울시 광진구 풋살장",
  "서울시 광진구 유모차 빌릴 곳",
  "서울시 광진구 카시트 빌릴 수 있어?",
  "광진구 텐트 빌릴 곳",
  "광진구 무료 주차장",
];

export default function Dashboard() {
  const router = useRouter();
  const [q, setQ] = useState("");
  // 문장으로 묻는 검색창은 AI 검색으로
  const ask = (query: string) => router.push(`/ask?q=${encodeURIComponent(query)}`);

  return (
    <main className="flex-1">
      {/* 검색 히어로 */}
      <section className="bg-gradient-to-br from-secondary-700 to-primary-600 px-4 pb-10 pt-8 text-white md:pb-14 md:pt-12">
        <div className="mx-auto max-w-3xl text-center">
          <h1 className="text-2xl font-bold md:text-4xl">사기 전에 찾고, 버리기 전에 나누는 동네</h1>
          <p className="mt-2 text-sm text-secondary-100 md:text-base">
            공유누리·공공데이터·민간이 연 공유자원을 한 번의 질문으로 찾아요
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (q.trim()) ask(q.trim());
            }}
            className="mt-6 flex gap-2"
          >
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder='예) "이번 주 토요일에 풋살 할 수 있는 곳 알려줘"'
              className="flex-1 rounded-xl border-2 border-white bg-white px-4 py-3 text-base text-gray-900 shadow-lg outline-none placeholder:text-gray-500 focus:border-primary-300 focus:ring-4 focus:ring-primary-300/50"
            />
            <button className="rounded-xl bg-primary-500 px-5 font-semibold hover:bg-primary-400">AI 검색</button>
          </form>
          <div className="mt-3 flex flex-wrap justify-center gap-2 text-sm">
            {EXAMPLES.map((ex) => (
              <button key={ex} onClick={() => ask(ex)} className="rounded-full bg-white/15 px-3 py-1 hover:bg-white/25">
                {ex}
              </button>
            ))}
          </div>
        </div>
      </section>

      <div className="mx-auto max-w-6xl px-4 py-8 md:px-6">
        {/* 나눔터 / 모음터 진입 */}
        <section className={`-mt-14 grid gap-4 ${TRADE_ENABLED ? "md:grid-cols-3" : "md:grid-cols-2"}`}>
          <EntryCard
            href="/share"
            title="나눔터"
            badge="찾기"
            desc="주차장·회의실·체육시설·물품까지, 내 주변에서 지금 쓸 수 있는 공유자원을 찾아요."
            cta="공유자원 찾기"
          />
          <EntryCard
            href="/gather"
            title="모음터"
            badge="기부·등록"
            desc="안 쓰는 물건은 기부하고, 비어 있는 공간은 등록하세요. 모인 자원은 나눔터에서 이웃과 함께 써요."
            cta="기부·등록하러 가기"
          />
          {TRADE_ENABLED && (
            <EntryCard
              href="/trade"
              title="바꿈터"
              badge="나눔·교환"
              desc="다 쓴 유아용품, 작아진 교복, 다 읽은 책. 버리기 전에 이웃과 나누고 바꿔요."
              cta="나눔·교환 글 보기"
            />
          )}
        </section>

        {/* 서울시 체육시설 예약 정보 Open API */}
        <OpenApiSection />
      </div>
    </main>
  );
}

function EntryCard({
  href,
  title,
  badge,
  desc,
  cta,
  steps,
}: {
  href: string;
  title: string;
  badge: string;
  desc: string;
  cta: string;
  steps?: string[];
}) {
  return (
    <Link
      href={href}
      className="group flex flex-col rounded-2xl border border-gray-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center gap-2">
        <h2 className="text-2xl font-bold text-gray-900">{title}</h2>
        <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-800">{badge}</span>
      </div>
      <p className="mt-2 flex-1 text-sm text-gray-600">{desc}</p>
      {steps && (
        <ol className="mt-4 flex flex-wrap items-center gap-1 text-xs text-gray-600">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-1">
              <span className="rounded-md bg-gray-100 px-2 py-1">
                {i + 1}. {s}
              </span>
              {i < steps.length - 1 && <span aria-hidden>→</span>}
            </li>
          ))}
        </ol>
      )}
      <span className="mt-4 font-semibold text-primary-700 group-hover:underline">{cta} →</span>
    </Link>
  );
}
