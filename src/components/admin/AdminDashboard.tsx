"use client";

import Link from "next/link";
import { formatDay, relative, useAdminData } from "@/lib/admin/client";
import type { DashboardData } from "@/lib/admin/types";
import { HBarChart } from "./charts";
import { AdminPage, AppStatusBadge, Card, ErrorBox, Loading, StatTile } from "./ui";

// 관리자 첫 화면: 처리할 일 → 검색 수요 → 데이터 상태
export default function AdminDashboard() {
  const { data: d, error, reload } = useAdminData<DashboardData>("admin_dashboard", {}, []);
  const count = (status: string) => d?.applications.filter((a) => a.status === status).reduce((t, a) => t + a.n, 0) ?? 0;

  return (
    <AdminPage title="대시보드" desc="오늘 처리할 일과 서로서로 데이터 상태를 한눈에 봐요.">
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!d && !error && <Loading />}
      {d && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
            <StatTile label="처리 대기 신청" value={count("submitted") + count("reviewing")} unit="건" note={`신청 ${count("submitted")} · 검토중 ${count("reviewing")}`} href="/admin/applications" tone={count("submitted") + count("reviewing") ? "warn" : "default"} />
            <StatTile label="방치된 신청" value={d.stale_applications.length} unit="건" note="7일 넘게 처리 없음" href="/admin/applications?stale=1" tone={d.stale_applications.length ? "alert" : "good"} />
            <StatTile label="승인 후 등록 대기" value={count("approved")} unit="건" note="나눔터 표출 전" href="/admin/applications?status=approved" />
            <StatTile label="이번 주 검색" value={d.searches.week} unit="회" note={`오늘 ${d.searches.today.toLocaleString()} · AI 질문 ${d.searches.ai_week.toLocaleString()}`} href="/admin/reports" />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card title="방치된 신청" desc="신청·검토중 상태로 7일 넘게 처리가 없어요. 오래된 순이에요." action={<Link href="/admin/applications" className="text-sm text-primary-600 hover:underline">전체 →</Link>}>
              {d.stale_applications.length === 0 ? (
                <p className="py-6 text-center text-sm text-success-700">✓ 방치된 신청이 없어요.</p>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {d.stale_applications.map((a) => (
                    <li key={a.id}>
                      <Link href={`/admin/applications/${a.id}`} className="flex items-center gap-3 py-2.5 hover:bg-gray-50">
                        <AppStatusBadge status={a.status} />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-medium text-gray-900">{a.title}</span>
                          <span className="block text-xs text-gray-500">
                            {a.org} · 접수 {formatDay(a.created_at)}
                          </span>
                        </span>
                        <span className="shrink-0 text-sm font-semibold text-danger-700 tabular-nums">{a.idle_days}일째</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Card>

            <Card title="검색 상위 키워드" desc="최근 7일 · 키워드 검색 기준 (AI 질문 제외)" action={<Link href="/admin/reports" className="text-sm text-primary-600 hover:underline">리포트 →</Link>}>
              <HBarChart
                rows={d.top_keywords.map((k) => ({ key: k.query, label: k.query, value: k.n, sub: k.zero ? `결과 없음 ${k.zero}` : undefined }))}
                valueLabel={(v) => `${v}회`}
              />
            </Card>
          </div>

          <div className="grid gap-4 lg:grid-cols-3">
            <Card title="찾았지만 없던 검색" desc="최근 30일 · 결과 0건 — 새로 모아야 할 자원">
              {d.zero_keywords.length === 0 ? (
                <p className="py-4 text-center text-sm text-gray-500">없어요.</p>
              ) : (
                <ol className="space-y-1.5 text-sm">
                  {d.zero_keywords.map((k, i) => (
                    <li key={k.query} className="flex items-center justify-between gap-2">
                      <span className="truncate text-gray-800">
                        <span className="mr-1.5 text-xs text-gray-400">{i + 1}</span>
                        {k.query.replace(/^\[AI\] /, "🤖 ")}
                      </span>
                      <span className="shrink-0 tabular-nums text-gray-600">{k.n}회</span>
                    </li>
                  ))}
                </ol>
              )}
            </Card>

            <Card title="자원 데이터 상태">
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Metric label="표출 중 자원" value={d.resources.total} href="/admin/resources" />
                <Metric label="갱신 필요 (90일↑)" value={d.resources.stale} href="/admin/resources?flag=stale" alert={d.resources.stale > 0} />
                <Metric label="평균 품질 점수" value={`${d.resources.quality_avg}%`} href="/admin/quality" />
                <Metric label="숨김·검토 대기" value={`${d.resources.hidden} · ${d.resources.pending}`} href="/admin/resources?status=hidden" />
                <Metric label="끊긴 링크" value={d.links.dead} href="/admin/links" alert={d.links.dead > 0} />
                <Metric label="중복 후보" value={d.duplicates_pending} href="/admin/duplicates" alert={d.duplicates_pending > 0} />
              </dl>
            </Card>

            <Card title="동기화" action={<Link href="/admin/sync" className="text-sm text-primary-600 hover:underline">자세히 →</Link>}>
              <ul className="space-y-2.5 text-sm">
                {d.sync.map((s) => (
                  <li key={s.code} className="flex items-center justify-between gap-2">
                    <span className="text-gray-800">{s.name}</span>
                    <span className="flex items-center gap-2 text-xs">
                      <span className="text-gray-500">{relative(s.last_synced_at)}</span>
                      {s.last_status === "failed" ? (
                        <span className="font-semibold text-danger-700">✕ 최근 실패</span>
                      ) : s.last_status === "success" ? (
                        <span className="font-semibold text-success-700">✓ 정상</span>
                      ) : (
                        <span className="text-gray-400">– 기록 없음</span>
                      )}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-gray-500">
                링크 점검: 마지막 {relative(d.links.last_checked_at)} · {d.links.checked.toLocaleString()}개 확인
              </p>
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}

function Metric({ label, value, href, alert }: { label: string; value: number | string; href: string; alert?: boolean }) {
  return (
    <Link href={href} className="rounded-lg bg-gray-50 p-2.5 hover:bg-gray-100">
      <dt className="text-xs text-gray-600">{label}</dt>
      <dd className={`mt-0.5 text-lg font-bold tabular-nums ${alert ? "text-danger-700" : "text-gray-900"}`}>
        {typeof value === "number" ? value.toLocaleString() : value}
      </dd>
    </Link>
  );
}
