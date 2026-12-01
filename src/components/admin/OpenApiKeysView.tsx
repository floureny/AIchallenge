"use client";

import { useState } from "react";
import { adminCall, formatDateTime, relative, useAdminData } from "@/lib/admin/client";
import { AdminPage, Card, Empty, ErrorBox, Loading, StatTile, dangerBtn, smallBtn } from "./ui";

type ApiKey = {
  id: string; prefix: string; org: string; purpose: string; status: "active" | "revoked";
  daily_limit: number; created_at: string; last_used_at: string | null; revoked_at: string | null;
  today: number; total: number;
};
type Data = { keys: ApiKey[]; today_calls: number; week: { day: string; calls: number }[] };

export default function OpenApiKeysView() {
  const { data, error, reload } = useAdminData<Data>("admin_openapi_keys", {}, []);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const setStatus = async (k: ApiKey, status: ApiKey["status"]) => {
    setBusy(k.id);
    setActionError(null);
    try {
      await adminCall("admin_openapi_set_key", { p_id: k.id, p_status: status });
      reload();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  };

  const active = data?.keys.filter((k) => k.status === "active").length;
  const weekTotal = data?.week.reduce((s, d) => s + d.calls, 0);
  const max = Math.max(1, ...(data?.week.map((d) => d.calls) ?? [1]));

  return (
    <AdminPage title="Open API 인증키" desc="서울시 체육시설 예약 정보 API(/openapi)의 발급 현황과 호출 수예요. 문제가 있는 키는 사용을 중지할 수 있어요.">
      {error && <ErrorBox message={error} onRetry={reload} />}
      {actionError && <ErrorBox message={actionError} />}
      {!data && !error && <Loading />}
      {data && (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <StatTile label="사용 중인 인증키" value={active} unit="개" note={`전체 발급 ${data.keys.length}개`} />
            <StatTile label="오늘 호출" value={data.today_calls} unit="회" />
            <StatTile label="최근 7일 호출" value={weekTotal} unit="회" />
          </div>

          <Card title="최근 7일 호출 수">
            <div className="flex h-32 items-end gap-2" role="img" aria-label={data.week.map((d) => `${d.day} ${d.calls}회`).join(", ")}>
              {data.week.map((d) => (
                <div key={d.day} className="flex min-w-0 flex-1 flex-col items-center gap-1">
                  <span className="text-xs tabular-nums text-gray-600">{d.calls.toLocaleString()}</span>
                  <div className="w-full rounded-t bg-primary-500" style={{ height: `${Math.max(2, (d.calls / max) * 88)}px` }} />
                  <span className="text-xs text-gray-500">{Number(d.day.slice(5, 7))}/{Number(d.day.slice(8, 10))}</span>
                </div>
              ))}
            </div>
          </Card>

          <Card title="발급된 인증키" desc="키 원문은 저장하지 않아 앞 8자만 보여요.">
            {data.keys.length === 0 ? (
              <Empty>아직 발급된 인증키가 없어요.</Empty>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full min-w-[52rem] text-left text-sm">
                  <thead className="border-b border-gray-200 text-gray-500">
                    <tr>
                      <th className="py-2 pr-3 font-medium">기관·서비스</th>
                      <th className="py-2 pr-3 font-medium">키</th>
                      <th className="py-2 pr-3 font-medium">상태</th>
                      <th className="py-2 pr-3 text-right font-medium">오늘 / 한도</th>
                      <th className="py-2 pr-3 text-right font-medium">누적</th>
                      <th className="py-2 pr-3 font-medium">발급 · 마지막 사용</th>
                      <th className="py-2 font-medium" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-100">
                    {data.keys.map((k) => (
                      <tr key={k.id} className={k.status === "revoked" ? "text-gray-400" : ""}>
                        <td className="max-w-[16rem] py-2 pr-3">
                          <p className="font-semibold text-gray-900">{k.org}</p>
                          <p className="truncate text-xs text-gray-500" title={k.purpose}>{k.purpose}</p>
                        </td>
                        <td className="py-2 pr-3 font-mono">{k.prefix}…</td>
                        <td className="py-2 pr-3">
                          {k.status === "active" ? (
                            <span className="rounded-full bg-success-50 px-2 py-0.5 text-xs font-semibold text-success-700">사용 중</span>
                          ) : (
                            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-xs font-semibold text-gray-600">중지</span>
                          )}
                        </td>
                        <td className="py-2 pr-3 text-right tabular-nums">{k.today.toLocaleString()} / {k.daily_limit.toLocaleString()}</td>
                        <td className="py-2 pr-3 text-right tabular-nums">{Number(k.total).toLocaleString()}</td>
                        <td className="py-2 pr-3 text-xs">
                          {formatDateTime(k.created_at)}
                          <span className="block text-gray-500">{k.last_used_at ? relative(k.last_used_at) : "사용 기록 없음"}</span>
                        </td>
                        <td className="py-2 text-right">
                          {k.status === "active" ? (
                            <button className={dangerBtn} disabled={busy === k.id} onClick={() => setStatus(k, "revoked")}>사용 중지</button>
                          ) : (
                            <button className={smallBtn} disabled={busy === k.id} onClick={() => setStatus(k, "active")}>다시 사용</button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </>
      )}
    </AdminPage>
  );
}
