"use client";

// 모음터 접수함: 주민 화면과 같은 분류(중분류 공간·물품·교육·강좌 → 소분류)와 단계로 걸러 처리한다.
// 분류는 주소(?mid=goods&sub=baby)로 정해져 왼쪽 메뉴와 같이 움직인다. 처리할 건은 오래된 순으로 먼저.
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { formatDay, useAdminData } from "@/lib/admin/client";
import { detailHref, KIND_LABEL, MID_OPERATIONS, MIDS, STEP_TABS, stepBadge, taxonOf, type GatherRow, type GatherSummary } from "@/lib/admin/gather";
import type { GroupKey } from "@/lib/taxonomy";
import { inputCls, Pagination } from "../../ui";
import { AdminPage, Card, Empty, ErrorBox, Loading, Segmented } from "../ui";

const SIZE = 20;

// 내부 테스트용 가상 데이터 표시 (테스트 후 private.purge_demo_data()로 일괄 삭제)
export function DemoBadge() {
  return (
    <span className="ml-1.5 rounded bg-violet-50 px-1.5 py-0.5 text-[11px] font-semibold text-violet-700" title="내부 테스트용 가상 데이터">
      🧪 테스트
    </span>
  );
}

// 예전 주소(?group=baby, ?group=org 등)를 새 분류로
function legacy(params: URLSearchParams): { mid?: GroupKey; sub?: string; kind?: string } {
  const g = params.get("group");
  if (!g) return {};
  if (g === "org") return { kind: "org" };
  return { mid: "goods", sub: g };
}

export default function GatherInbox() {
  const params = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const old = legacy(new URLSearchParams(params.toString()));
  const mid = ((params.get("mid") as GroupKey | null) ?? old.mid ?? "") as GroupKey | "";
  const sub = params.get("sub") ?? old.sub ?? "";
  const kind = params.get("kind") ?? old.kind ?? "";
  const step = params.get("step") ?? "";
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [prevKey, setPrevKey] = useState(params.toString());
  if (prevKey !== params.toString()) {
    setPrevKey(params.toString());
    setPage(1); // 분류·단계가 바뀌면 첫 쪽부터
  }

  // 주소를 바꿔 거른다 (왼쪽 메뉴·뒤로 가기와 같이 움직인다)
  const go = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params.toString());
    next.delete("group");
    for (const [k, v] of Object.entries(patch)) {
      if (v) next.set(k, v);
      else next.delete(k);
    }
    router.replace(`${pathname}${next.size ? `?${next}` : ""}`);
  };

  const summary = useAdminData<GatherSummary>("admin_gather_summary", { p_mid: mid || null, p_sub: sub || null }, []);
  const { data, error, loading, reload } = useAdminData<GatherRow[]>(
    "admin_gather_inbox",
    { p_mid: mid || null, p_sub: sub || null, p_kind: kind || null, p_step: step || null, p_q: query || null, p_page: page, p_size: SIZE },
    [],
  );
  const total = data?.[0]?.total ?? 0;
  const s = summary.data;
  const tabCount = (v: string) =>
    !s ? null : v === "" ? s.total : v === "stale" ? s.stale : v === "rejected" ? s.rejected : v === "expired" ? s.expired : (s.by_step[v] ?? 0);
  const group = mid ? MIDS.find((g) => g.key === mid) : undefined;
  const here = taxonOf(mid, sub);
  const ops = mid ? MID_OPERATIONS[mid]?.map((o) => ({ ...o, href: sub ? `${o.href}?sub=${sub}` : o.href })) : undefined;
  const badge = (n: number | undefined) => (s && n ? <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-800" title="처리할 건">{n}</span> : null);

  return (
    <AdminPage
      title={mid ? `모음터 접수함 · ${here.path}` : "모음터 접수함"}
      desc="물품·공간·교육·강좌 등록을 주민 화면과 같은 분류로 처리해요. 단계는 신청 → 접수 → 검수 → 승인 → 등록·표출이에요."
    >
      {/* 중분류 탭 → 소분류 칩 (주민 화면과 같은 분류) */}
      <div>
        <div role="tablist" aria-label="중분류" className="flex gap-1 overflow-x-auto border-b border-gray-200">
          {[{ key: "", label: "전체", icon: "🗂️" }, ...MIDS].map((g) => {
            const on = mid === g.key;
            const n = g.key ? s?.by_mid[g.key] : Object.values(s?.by_mid ?? {}).reduce((a, b) => a + b, 0);
            return (
              <button
                key={g.label}
                role="tab"
                aria-selected={on}
                onClick={() => go({ mid: g.key || null, sub: null, kind: null })}
                className={`flex shrink-0 items-center gap-1.5 border-b-[3px] px-4 py-2 text-sm font-semibold ${on ? "border-primary-500 text-primary-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}
              >
                <span aria-hidden>{g.icon}</span> {g.label} {badge(n)}
              </button>
            );
          })}
        </div>
        {group && group.items.length > 1 && (
          <div role="radiogroup" aria-label="소분류" className="mt-2 flex flex-wrap gap-2">
            {[{ key: "", label: `${group.label} 전체`, icon: group.icon }, ...group.items].map((i) => {
              const on = sub === i.key;
              return (
                <button
                  key={i.key || "all"}
                  role="radio"
                  aria-checked={on}
                  onClick={() => go({ sub: i.key || null, kind: null })}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3.5 py-1.5 text-sm ${
                    on ? "border-primary-500 bg-primary-50 font-semibold text-primary-800" : "border-gray-300 bg-white text-gray-700 hover:border-gray-400"
                  }`}
                >
                  <span aria-hidden>{i.icon}</span>
                  {i.label}
                  {i.key && badge(s?.by_sub[`${group.key}:${i.key}`])}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* 중분류에 따로 있는 운영 화면 (물품의 대여 운영, 고른 소분류를 그대로 넘긴다) */}
      {ops && (
        <section aria-label={`${here.path} 운영`} className="rounded-2xl border border-primary-200 bg-primary-50/50 p-4">
          <p className="text-sm font-semibold text-gray-900">
            <span aria-hidden>{here.icon}</span> {here.path} 대여 운영
          </p>
          <div className="mt-2 grid gap-2 sm:grid-cols-3">
            {ops.map((o) => (
              <Link key={o.href} href={o.href} className="rounded-xl border border-gray-200 bg-white px-3 py-2.5 text-sm hover:border-primary-400">
                <span className="font-semibold text-gray-900">
                  <span aria-hidden>{o.icon}</span> {o.label}
                </span>
                <span className="block text-xs text-gray-500">{o.desc}</span>
              </Link>
            ))}
          </div>
        </section>
      )}

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Segmented
            label="단계"
            value={step}
            options={STEP_TABS.map((t) => {
              const n = tabCount(t.value);
              return { value: t.value, label: n === null ? t.label : `${t.label} ${n}` };
            })}
            onChange={(v) => go({ step: v || null })}
          />
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setQuery(q.trim());
              setPage(1);
            }}
            className="flex w-full gap-2 sm:w-auto"
          >
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="품목·신청자·접수번호" className={`${inputCls} sm:w-56`} aria-label="접수 검색" />
            <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">검색</button>
          </form>
        </div>

        {kind && (
          <p className="mt-3 text-sm text-gray-600">
            접수 경로: <b>{KIND_LABEL[kind as keyof typeof KIND_LABEL] ?? kind}</b>만 보는 중 ·{" "}
            <button type="button" onClick={() => go({ kind: null })} className="text-primary-700 hover:underline">
              전체 보기
            </button>
          </p>
        )}
        <p className="mt-3 text-sm text-gray-600">
          총 <b className="text-gray-900">{total.toLocaleString()}</b>건
        </p>
        {(error || summary.error) && <ErrorBox message={error ?? summary.error ?? ""} onRetry={() => (reload(), summary.reload())} />}
        {loading && !data && <Loading />}
        {data && data.length === 0 && <Empty>조건에 맞는 접수가 없어요.</Empty>}
        {data && data.length > 0 && (
          <div className="mt-2 overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <caption className="sr-only">모음터 접수 목록</caption>
              <thead>
                <tr className="border-y-2 border-gray-800 text-gray-700">
                  <th scope="col" className="w-20 py-2.5 font-semibold">단계</th>
                  <th scope="col" className="text-left font-semibold">품목 · 접수 경로</th>
                  <th scope="col" className="w-36 font-semibold">분류</th>
                  <th scope="col" className="w-32 font-semibold">신청자</th>
                  <th scope="col" className="w-40 font-semibold">거점 · 지역</th>
                  <th scope="col" className="w-24 font-semibold">접수일</th>
                  <th scope="col" className="w-28 font-semibold">마지막 처리</th>
                </tr>
              </thead>
              <tbody>
                {data.map((r) => {
                  const b = stepBadge(r);
                  return (
                    <tr key={`${r.kind}-${r.id}`} className={`border-b border-gray-200 hover:bg-gray-50 ${r.stale ? "bg-danger-50/40" : ""}`}>
                      <td className="py-3 text-center">
                        <span className={`inline-block rounded px-2 py-0.5 text-xs font-semibold ${b.cls}`}>{b.label}</span>
                      </td>
                      <td>
                        <Link href={detailHref(r)} className="font-medium text-gray-900 hover:text-primary-600 hover:underline">
                          {r.title}
                        </Link>
                        <span className="block text-xs text-gray-500">
                          {KIND_LABEL[r.kind]} · <span className="font-mono">{r.receipt_no}</span>
                          {r.is_demo && <DemoBadge />}
                        </span>
                      </td>
                      <td className="text-center text-gray-700">
                        <span aria-hidden>{taxonOf(r.mid, r.sub).icon}</span> {taxonOf(r.mid, r.sub).path}
                      </td>
                      <td className="truncate text-center text-gray-600">{r.who}</td>
                      <td className="truncate text-center text-gray-600">{r.place ?? "-"}</td>
                      <td className="text-center text-gray-600">{formatDay(r.created_at)}</td>
                      <td className="text-center">
                        {r.stale ? (
                          <span className="font-semibold text-danger-700">⚠ {r.idle_days}일째 방치</span>
                        ) : (
                          <span className="text-gray-600">{r.idle_days === 0 ? "오늘" : `${r.idle_days}일 전`}</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <Pagination page={page} total={total} size={SIZE} onChange={setPage} />
      </Card>
    </AdminPage>
  );
}
