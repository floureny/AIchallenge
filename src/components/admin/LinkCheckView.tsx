"use client";

import Link from "next/link";
import { useState } from "react";
import { ADMIN_SOURCE_LABEL, formatDateTime, relative, useAdminData } from "@/lib/admin/client";
import type { LinkReport } from "@/lib/admin/types";
import { primaryBtn } from "../ui";
import { AdminPage, Card, Empty, ErrorBox, LinkBadge, Loading, Segmented, StatTile } from "./ui";

export default function LinkCheckView() {
  const { data: r, error, reload } = useAdminData<LinkReport>("admin_link_report", {}, []);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [tab, setTab] = useState<"dead" | "suspect">("dead");

  const runNow = async () => {
    setRunning(true);
    setResult(null);
    try {
      const res = await fetch("/api/admin/link-check", { method: "POST" });
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? "점검하지 못했어요.");
      setResult({
        ok: true,
        text: body.queued === 0 ? "지금 점검할 링크가 없어요. (최근 14일 안에 모두 점검함)" : `${body.checked.toLocaleString()}개 점검 · 실패 ${body.failed.toLocaleString()}개${body.queued > body.checked ? ` · 남은 ${(body.queued - body.checked).toLocaleString()}개는 다음 점검 때` : ""}`,
      });
      reload();
    } catch (e) {
      setResult({ ok: false, text: (e as Error).message });
    } finally {
      setRunning(false);
    }
  };

  const broken = r?.broken.filter((b) => (tab === "dead" ? b.fail_count >= 2 : b.fail_count === 1)) ?? [];

  return (
    <AdminPage
      title="링크 점검"
      desc="예약·안내 링크를 주기적으로 열어 보고 끊긴 링크를 찾아요. 연속 2번 실패하면 '끊긴 링크', 1번이면 '확인 필요'예요. 접근 거부(401·403)는 살아 있는 것으로 봐요."
      action={
        <button onClick={runNow} disabled={running} className={primaryBtn}>
          {running ? "점검 중… (최대 1분)" : "🔗 지금 점검 (200개)"}
        </button>
      }
    >
      {result && <p className={`rounded-lg p-3 text-sm ${result.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{result.text}</p>}
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!r && !error && <Loading />}
      {r && (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <StatTile label="점검 대상 링크" value={r.summary.urls} unit="개" note={`점검 완료 ${Math.round((100 * r.summary.checked) / Math.max(r.summary.urls, 1))}%`} />
            <StatTile label="정상" value={r.summary.ok} unit="개" tone="good" />
            <StatTile label="✕ 끊긴 링크" value={r.summary.dead} unit="개" tone={r.summary.dead ? "alert" : "default"} />
            <StatTile label="! 확인 필요" value={r.summary.suspect} unit="개" tone={r.summary.suspect ? "warn" : "default"} />
            <StatTile label="최근 24시간 점검" value={r.summary.checked_24h} unit="개" note={`마지막 ${relative(r.summary.last_checked_at)}`} />
          </div>
          <p className="text-xs text-gray-500">
            자동 점검: 매일 새벽 3시(한국시간) 서울 리전에서 최대 2,000개씩 — 처음 보는 링크(지자체·민간 우선) → 실패했던 링크 → 14일 지난 링크 순서로 점검해요.
          </p>

          <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
            <Card title="문제 링크" action={<Segmented label="종류" value={tab} options={[{ value: "dead", label: `끊김 ${r.summary.dead}` }, { value: "suspect", label: `확인 필요 ${r.summary.suspect}` }]} onChange={setTab} />}>
              {broken.length === 0 ? (
                <Empty>✓ 해당하는 링크가 없어요.</Empty>
              ) : (
                <ul className="divide-y divide-gray-100">
                  {broken.map((b) => (
                    <li key={b.url} className="py-2.5 text-sm">
                      <div className="flex flex-wrap items-center gap-2">
                        <LinkBadge state={b.fail_count >= 2 ? "dead" : "suspect"} />
                        <span className="text-xs text-gray-600">
                          {b.status_code ? `HTTP ${b.status_code}` : ""} {b.error} · 연속 {b.fail_count}회
                        </span>
                      </div>
                      <a href={b.url} target="_blank" rel="noopener noreferrer" className="mt-0.5 block truncate text-xs text-primary-600 hover:underline">
                        {b.url} ↗
                      </a>
                      <p className="mt-0.5 text-xs text-gray-500">
                        {b.example ? (
                          <>
                            <Link href={`/admin/resources/${b.example.id}`} className="font-medium text-gray-800 hover:underline">
                              {b.example.name}
                            </Link>{" "}
                            ({ADMIN_SOURCE_LABEL[b.example.source]}){b.resources > 1 && ` 외 ${b.resources - 1}개`}
                          </>
                        ) : (
                          "연결된 자원 없음"
                        )}
                        {" · "}점검 {formatDateTime(b.checked_at)} · 마지막 정상 {b.last_ok_at ? formatDateTime(b.last_ok_at) : "기록 없음"}
                      </p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="mt-2 text-xs text-gray-500">
                끊긴 링크가 있는 자원만 모아 보려면{" "}
                <Link href="/admin/resources?flag=dead" className="text-primary-600 hover:underline">
                  자원 관리 → 끊긴 링크
                </Link>
                에서 한꺼번에 숨기거나 고칠 수 있어요.
              </p>
            </Card>

            <Card title="문제가 많은 사이트" desc="같은 사이트에 실패가 몰리면 사이트 개편·주소 변경일 수 있어요.">
              {r.by_host.length === 0 ? (
                <p className="text-sm text-gray-500">없어요.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-gray-300 text-xs text-gray-600">
                      <th className="py-1.5 text-left font-medium">사이트</th>
                      <th className="w-12 text-right font-medium">끊김</th>
                      <th className="w-14 text-right font-medium">확인</th>
                    </tr>
                  </thead>
                  <tbody>
                    {r.by_host.map((h) => (
                      <tr key={h.host} className="border-b border-gray-100">
                        <td className="max-w-0 truncate py-1.5 text-gray-800" title={h.host}>
                          {h.host}
                          <span className="block text-xs text-gray-500">{h.checked.toLocaleString()}개 점검</span>
                        </td>
                        <td className="text-right font-semibold tabular-nums text-danger-700">{h.dead}</td>
                        <td className="text-right tabular-nums text-amber-700">{h.suspect}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </Card>
          </div>
        </>
      )}
    </AdminPage>
  );
}
