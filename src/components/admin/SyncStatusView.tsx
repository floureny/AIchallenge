"use client";

import { ADMIN_SOURCE_LABEL, formatDateTime, olderThanHours, relative, useAdminData } from "@/lib/admin/client";
import type { AdminSource, SyncRun, SyncStatus } from "@/lib/admin/types";
import { AdminPage, Card, ErrorBox, Loading } from "./ui";

// 동기화로 받는 출처: 이 시간이 지나도록 성공이 없으면 '늦음'으로 표시
const EXPECTED_HOURS: Record<string, number> = { eshare: 48, seoul: 48 };
const COMMAND: Record<string, string> = { eshare: "npm run sync", seoul: "npm run sync:seoul", opendata: "npm run import" };

const minutes = (r: SyncRun) => Math.max(1, Math.round((Date.parse(r.finished_at) - Date.parse(r.started_at)) / 60_000));

function RunStatus({ run }: { run: SyncRun | null }) {
  if (!run) return <span className="text-sm text-gray-400">– 실행 기록 없음</span>;
  return run.status === "success" ? (
    <span className="text-sm font-semibold text-success-700">✓ 성공</span>
  ) : (
    <span className="text-sm font-semibold text-danger-700">✕ 실패</span>
  );
}

export default function SyncStatusView() {
  const { data: s, error, reload } = useAdminData<SyncStatus>("admin_sync_status", {}, []);
  const synced = s?.sources.filter((x) => x.code in COMMAND) ?? [];
  const direct = s?.sources.filter((x) => !(x.code in COMMAND)) ?? [];

  return (
    <AdminPage title="동기화 상태" desc="공유누리·서울시 공공서비스예약·공공데이터에서 자원을 받아 온 기록이에요. 성공·실패를 모두 남겨요.">
      {error && <ErrorBox message={error} onRetry={reload} />}
      {!s && !error && <Loading />}
      {s && (
        <>
          <div className="grid gap-4 md:grid-cols-3">
            {synced.map((src) => {
              const late = Boolean(EXPECTED_HOURS[src.code]) && olderThanHours(src.last_synced_at, EXPECTED_HOURS[src.code]);
              const run = src.last_run;
              return (
                <Card key={src.code} className={run?.status === "failed" ? "border-danger-200" : late ? "border-amber-200" : ""}>
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h2 className="font-bold text-gray-900">{src.name}</h2>
                      <p className="text-xs text-gray-500">{src.provider}</p>
                    </div>
                    <RunStatus run={run} />
                  </div>
                  <dl className="mt-3 grid grid-cols-[6.5rem_1fr] gap-y-1.5 text-sm">
                    <dt className="text-gray-500">마지막 수집</dt>
                    <dd className={late ? "font-semibold text-amber-800" : "text-gray-900"}>
                      {relative(src.last_synced_at)}
                      {late && " ⚠ 늦음"}
                      <span className="block text-xs font-normal text-gray-500">{formatDateTime(src.last_synced_at)}</span>
                    </dd>
                    <dt className="text-gray-500">최근 실행</dt>
                    <dd className="text-gray-900">
                      {run ? `${formatDateTime(run.started_at)} · ${minutes(run)}분` : "-"}
                    </dd>
                    <dt className="text-gray-500">받은 건수</dt>
                    <dd className="tabular-nums text-gray-900">
                      {run?.upserted?.toLocaleString() ?? "-"}
                      {run?.removed ? <span className="text-xs text-gray-500"> · 원본에서 내려간 {run.removed}건 삭제</span> : null}
                    </dd>
                    <dt className="text-gray-500">지금 표출</dt>
                    <dd className="tabular-nums text-gray-900">
                      {src.approved.toLocaleString()}건{src.hidden ? <span className="text-xs text-gray-500"> · 숨김 {src.hidden}</span> : null}
                    </dd>
                    <dt className="text-gray-500">7일간 실패</dt>
                    <dd className={src.failures_7d ? "font-semibold text-danger-700" : "text-gray-900"}>{src.failures_7d}회</dd>
                  </dl>
                  {run?.status === "failed" && run.error && (
                    <p className="mt-3 rounded-lg bg-danger-50 p-2 text-xs text-danger-700">
                      <b>실패 내용</b>
                      <br />
                      {run.error}
                    </p>
                  )}
                  <p className="mt-3 text-xs text-gray-500">
                    수동 실행: <code className="rounded bg-gray-100 px-1">{COMMAND[src.code]}</code>
                  </p>
                </Card>
              );
            })}
          </div>

          <Card title="직접 등록 출처" desc="동기화가 아니라 모음터 승인·엑셀 가져오기로 들어오는 자원이에요. 동기화가 이 자원을 지우지 않아요.">
            <ul className="flex flex-wrap gap-4 text-sm">
              {direct.map((d) => (
                <li key={d.code}>
                  <span className="text-gray-700">{ADMIN_SOURCE_LABEL[d.code as AdminSource] ?? d.name}</span>{" "}
                  <b className="tabular-nums text-gray-900">{d.approved.toLocaleString()}</b>건
                  {d.hidden ? <span className="text-xs text-gray-500"> (숨김 {d.hidden})</span> : null}
                </li>
              ))}
            </ul>
          </Card>

          <Card title="실행 기록" desc="최근 30회">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[640px] text-sm">
                <thead>
                  <tr className="border-y-2 border-gray-800 text-gray-700">
                    <th className="w-20 py-2 font-semibold">결과</th>
                    <th className="w-36 text-left font-semibold">출처</th>
                    <th className="w-36 font-semibold">시작</th>
                    <th className="w-16 font-semibold">걸린 시간</th>
                    <th className="w-20 text-right font-semibold">받은 건수</th>
                    <th className="w-14 text-right font-semibold">삭제</th>
                    <th className="pl-3 text-left font-semibold">메시지</th>
                  </tr>
                </thead>
                <tbody>
                  {s.runs.map((r) => (
                    <tr key={r.id} className={`border-b border-gray-200 ${r.status === "failed" ? "bg-danger-50/50" : ""}`}>
                      <td className="py-2 text-center">
                        <RunStatus run={r} />
                      </td>
                      <td className="text-gray-800">{s.sources.find((x) => x.code === r.source)?.name ?? r.source}</td>
                      <td className="text-center text-gray-600">{formatDateTime(r.started_at)}</td>
                      <td className="text-center tabular-nums text-gray-600">{minutes(r)}분</td>
                      <td className="text-right tabular-nums text-gray-800">{r.upserted?.toLocaleString() ?? "-"}</td>
                      <td className="text-right tabular-nums text-gray-600">{r.removed ?? "-"}</td>
                      <td className="max-w-0 truncate pl-3 text-xs text-gray-600" title={r.error ?? r.note ?? ""}>
                        {r.error ?? r.note ?? ""}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>
        </>
      )}
    </AdminPage>
  );
}
