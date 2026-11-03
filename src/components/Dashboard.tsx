"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { CATEGORIES, categoryOf, SOURCE_LABEL } from "@/lib/categories";
import { TRADE_ENABLED } from "@/lib/features";
import { getPopularSearches, getRecentResources, getResourceStats, type ResourceStats } from "@/lib/stats";

const EXAMPLES = ["이번 주 토요일 풋살할 곳", "내 주변 무료 주차장", "주말에 회의실 빌리기", "텐트 빌릴 곳"];

export default function Dashboard() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [stats, setStats] = useState<ResourceStats | null>(null);
  const [popular, setPopular] = useState<{ query: string; n: number }[] | null>(null);
  const [unmet, setUnmet] = useState<{ query: string; n: number }[] | null>(null);
  const [recent, setRecent] = useState<Awaited<ReturnType<typeof getRecentResources>> | null>(null);

  useEffect(() => {
    getResourceStats().then(setStats).catch(() => {});
    getPopularSearches().then(setPopular);
    getPopularSearches(true).then(setUnmet);
    getRecentResources().then(setRecent);
  }, []);

  const go = (query: string) => router.push(`/share?q=${encodeURIComponent(query)}`);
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

      <div className="mx-auto max-w-6xl space-y-8 px-4 py-8 md:px-6">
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
            badge="등록"
            desc="아파트·교회·상가·기관의 비어 있는 주차장, 공간, 물품을 등록 신청하세요. 검토·승인 후 나눔터에 표출됩니다."
            cta="우리 자원 등록 신청"
            steps={["신청", "검토", "승인", "등록·표출"]}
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

        {/* 현황 */}
        <section>
          <h2 className="mb-3 text-lg font-bold text-gray-900">공유자원 현황</h2>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatTile label="전체 공유자원" value={stats?.total} emphasis />
            <StatTile label={SOURCE_LABEL.eshare} value={stats?.bySource.eshare} note="공공기관·지자체 시설·물품" />
            <StatTile label={SOURCE_LABEL.seoul} value={stats?.bySource.seoul} note="접수 상태 포함" />
            <StatTile label={SOURCE_LABEL.opendata} value={stats?.bySource.opendata} note="공공데이터포털 개방 자료" />
            <StatTile label={SOURCE_LABEL.private} value={stats?.bySource.private} note="모음터 승인 자원" />
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
          {/* 분류별 자원 수: 단일 계열 막대 (한 가지 색) */}
          <div className="rounded-2xl border border-gray-200 bg-white p-5">
            <h2 className="text-lg font-bold text-gray-900">분류별 자원</h2>
            <p className="mb-4 text-xs text-gray-500">누르면 나눔터에서 해당 분류를 보여 줘요</p>
            <CategoryBars stats={stats} />
          </div>

          {/* 수요 신호 */}
          <div className="space-y-4">
            <QueryList
              title="많이 찾는 검색어"
              note="최근 30일"
              items={popular}
              empty="아직 쌓인 검색 기록이 적어요."
              onPick={go}
            />
            <QueryList
              title="찾았지만 없었던 자원"
              note="공급이 필요한 곳 — 지자체 정책 참고용"
              items={unmet}
              empty="결과 없이 끝난 검색이 아직 없어요."
              onPick={go}
              warn
            />
          </div>
        </section>

        {/* 최근 등록 */}
        <section className="rounded-2xl border border-gray-200 bg-white p-5">
          <div className="mb-3 flex items-baseline justify-between">
            <h2 className="text-lg font-bold text-gray-900">최근 등록된 자원</h2>
            <span className="text-xs text-gray-500">공공데이터·민간</span>
          </div>
          {recent === null ? (
            <Skeleton rows={3} />
          ) : (
            <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {recent.map((r) => (
                <li key={r.id} className="rounded-lg border border-gray-100 p-3">
                  <div className="flex items-center gap-1.5 text-xs text-gray-500">
                    <span className="h-2 w-2 rounded-full" style={{ background: categoryOf(r.category).color }} />
                    {categoryOf(r.category).label} · {SOURCE_LABEL[r.source]}
                  </div>
                  <p className="mt-1 truncate font-medium text-gray-900">{r.name}</p>
                  <p className="truncate text-xs text-gray-500">{[r.sido, r.sigungu].filter(Boolean).join(" ") || r.address}</p>
                </li>
              ))}
            </ul>
          )}
        </section>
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

function StatTile({ label, value, note, emphasis }: { label: string; value?: number; note?: string; emphasis?: boolean }) {
  return (
    <div className={`rounded-2xl border p-4 ${emphasis ? "border-primary-200 bg-primary-50" : "border-gray-200 bg-white"}`}>
      <p className="text-sm text-gray-600">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-gray-900 md:text-3xl">
        {value === undefined ? <span className="text-gray-300">—</span> : value.toLocaleString()}
        <span className="ml-0.5 text-base font-medium text-gray-500">건</span>
      </p>
      {note && <p className="mt-1 text-xs text-gray-500">{note}</p>}
    </div>
  );
}

function CategoryBars({ stats }: { stats: ResourceStats | null }) {
  if (!stats) return <Skeleton rows={7} />;
  const rows = CATEGORIES.filter((c) => (stats.byCategory[c.value] ?? 0) > 0).sort(
    (a, b) => (stats.byCategory[b.value] ?? 0) - (stats.byCategory[a.value] ?? 0),
  );
  const max = Math.max(...rows.map((c) => stats.byCategory[c.value] ?? 0));

  return (
    <ul className="space-y-2.5">
      {rows.map((c) => {
        const n = stats.byCategory[c.value] ?? 0;
        return (
          <li key={c.value}>
            <Link
              href={`/share?category=${c.value}`}
              title={`${c.label} ${n.toLocaleString()}건`}
              className="group grid grid-cols-[6.5rem_1fr_4.5rem] items-center gap-3 rounded-md py-0.5 hover:bg-gray-50"
            >
              <span className="flex items-center gap-1.5 text-sm text-gray-700">
                <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: c.color }} />
                {c.label}
              </span>
              <span className="h-3 rounded-r bg-gray-100">
                <span
                  className="block h-3 rounded-r bg-primary-500 transition group-hover:bg-primary-600"
                  style={{ width: `${Math.max((n / max) * 100, 1)}%` }}
                />
              </span>
              <span className="text-right text-sm tabular-nums text-gray-700">{n.toLocaleString()}</span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

function QueryList({
  title,
  note,
  items,
  empty,
  onPick,
  warn,
}: {
  title: string;
  note: string;
  items: { query: string; n: number }[] | null;
  empty: string;
  onPick: (q: string) => void;
  warn?: boolean;
}) {
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-5">
      <h2 className="text-lg font-bold text-gray-900">{title}</h2>
      <p className="mb-3 text-xs text-gray-500">{note}</p>
      {items === null ? (
        <Skeleton rows={3} />
      ) : items.length === 0 ? (
        <p className="text-sm text-gray-400">{empty}</p>
      ) : (
        <ol className="flex flex-wrap gap-2">
          {items.map((it) => (
            <li key={it.query}>
              <button
                onClick={() => onPick(it.query)}
                className={`rounded-full border px-3 py-1 text-sm ${
                  warn ? "border-amber-200 bg-amber-50 text-amber-900" : "border-gray-200 bg-gray-50 text-gray-700"
                } hover:brightness-95`}
              >
                {it.query} <span className="tabular-nums text-xs opacity-60">{it.n}</span>
              </button>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

function Skeleton({ rows }: { rows: number }) {
  return (
    <div className="space-y-2">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="h-4 animate-pulse rounded bg-gray-100" />
      ))}
    </div>
  );
}
