"use client";

// 기부 진행 조회 + 화면 안 알림 카드 (문자·알림톡은 목업)
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { DONATION_STATUS, DONATION_STEPS, fmtDay, type DonationStatus, type Notice } from "@/lib/baby";
import { TRADE_ENABLED } from "@/lib/features";
import { supabase } from "@/lib/supabase";
import { Breadcrumb, inputCls, primaryBtn } from "../ui";

type Status = {
  receipt_no: string;
  item: string;
  icon: string;
  model: string | null;
  depot: string;
  depot_address: string;
  depot_hours: string;
  delivery: "dropoff" | "pickup";
  status: DonationStatus;
  created_at: string;
  expires_at: string;
  reject_kind: "safety" | "other" | null;
  reject_reason: string | null;
  asset_no: string | null;
  rental_count: number | null;
  notices: Notice[];
};

// 바꿈터를 끈 동안은 DB가 만든 불합격 안내 속 바꿈터 대목을 거점 반환 안내로 바꿔 보여 준다
const noticeText = (message: string, depot: string) =>
  TRADE_ENABLED ? message : message.replace(/ 돌려받으시거나 바꿈터 나눔 글로 이웃에게 넘길 수 있어요\.$/, ` ${depot}에서 돌려받으실 수 있어요.`);

export default function DonationStatusView() {
  const initial = (useSearchParams().get("no") ?? "").toUpperCase();
  const [no, setNo] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [state, setState] = useState<{ key: string; value: Status | null } | null>(null);

  useEffect(() => {
    if (!query) return;
    let alive = true;
    supabase.rpc("baby_donation_status", { p_receipt_no: query }).then(({ data }) => alive && setState({ key: query, value: (data as Status | null) ?? null }));
    return () => {
      alive = false;
    };
  }, [query]);

  const loading = !!query && state?.key !== query;
  const result = state?.key === query ? state.value : undefined;
  const lookup = (code: string) => setQuery(code.trim().toUpperCase());

  const stepIndex = result ? (result.status === "inspecting" ? 1 : DONATION_STEPS.findIndex((s) => s.value === result.status)) : -1;

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-2xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { label: "기부 진행 조회" }]} />
        <h1 className="mt-4 text-xl font-bold text-gray-900">기부 진행 조회</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookup(no);
          }}
          className="mt-3 flex gap-2"
        >
          <input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="접수번호 (예: D3A7K21)" aria-label="접수번호" className={`${inputCls} font-mono uppercase`} />
          <button className="shrink-0 rounded-lg bg-gray-800 px-4 text-sm text-white">조회</button>
        </form>

        {loading && <p className="py-8 text-center text-sm text-gray-400">조회 중…</p>}
        {!loading && result === null && <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">해당 접수번호를 찾을 수 없어요.</p>}
        {!loading && result && (
          <div className="mt-4 space-y-4">
            <section className="rounded-2xl border border-gray-200 bg-white p-5">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-sm text-gray-500">접수번호 {result.receipt_no}</p>
                  <h2 className="mt-1 text-lg font-bold text-gray-900">
                    <span aria-hidden>{result.icon}</span> {result.item}
                    {result.model && <span className="ml-1 text-sm font-normal text-gray-600">{result.model}</span>}
                  </h2>
                  <p className="text-sm text-gray-600">
                    {result.depot} · {result.delivery === "dropoff" ? "거점 반입" : "방문 수거"}
                  </p>
                </div>
                <span className={`shrink-0 rounded px-2 py-1 text-xs font-semibold ${DONATION_STATUS[result.status].cls}`}>{DONATION_STATUS[result.status].label}</span>
              </div>

              {result.status === "rejected" ? (
                <div className="mt-4 rounded-xl bg-danger-50 p-3 text-sm text-danger-700">
                  <b>대여 물품으로 등록하지 못했어요.</b> {result.reject_reason}
                  {result.reject_kind === "other" ? (
                    TRADE_ENABLED ? (
                      <p className="mt-2 text-gray-700">
                        안전 문제가 아니어서 이웃에게 직접 나눌 수 있어요.{" "}
                        <Link
                          href={`/trade/new?kind=share&category=baby&title=${encodeURIComponent(`${result.item} 나눔해요`)}&body=${encodeURIComponent(`${result.model ?? result.item} 나눔해요. (모음터 기부 접수번호 ${result.receipt_no})`)}`}
                          className="font-semibold text-primary-700 underline"
                        >
                          바꿈터 나눔 글로 올리기 →
                        </Link>
                      </p>
                    ) : (
                      <p className="mt-2 text-gray-700">안전 문제가 아니어서 {result.depot}에서 물품을 돌려받으실 수 있어요.</p>
                    )
                  ) : (
                    <p className="mt-1 text-gray-700">안전을 위해 다른 곳으로도 넘기지 않고 폐기를 안내드려요.</p>
                  )}
                </div>
              ) : result.status === "expired" ? (
                <p className="mt-4 rounded-xl bg-gray-100 p-3 text-sm text-gray-700">반입 기한({fmtDay(result.expires_at)})이 지나 접수가 끝났어요. 다시 신청해 주세요.</p>
              ) : (
                <ol className="mt-5 grid grid-cols-4 gap-1.5">
                  {DONATION_STEPS.map((s, i) => (
                    <li key={s.value} className="text-center">
                      <span className={`mx-auto grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i <= stepIndex ? "bg-primary-500 text-white" : "bg-gray-200 text-gray-500"}`}>
                        {i < stepIndex ? "✓" : i + 1}
                      </span>
                      <span className={`mt-1 block text-xs ${i <= stepIndex ? "font-semibold text-gray-900" : "text-gray-500"}`}>{s.label}</span>
                    </li>
                  ))}
                </ol>
              )}
              {result.status === "submitted" && result.delivery === "dropoff" && (
                <p className="mt-4 rounded-lg bg-primary-50 p-3 text-sm text-primary-900">
                  📍 <b>{fmtDay(result.expires_at)}까지</b> {result.depot}({result.depot_hours})로 가져다주세요. {result.depot_address}
                </p>
              )}
              {result.asset_no && (
                <p className="mt-4 rounded-lg bg-success-50 p-3 text-sm text-success-700">
                  물품번호 <b className="font-mono">{result.asset_no}</b> · 지금까지 <b>{result.rental_count ?? 0}가정</b>이 빌려 썼어요
                </p>
              )}
            </section>

            <section className="rounded-2xl border border-gray-200 bg-white p-5">
              <h3 className="flex items-center gap-2 font-bold text-gray-900">
                🔔 알림 <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">문자·알림톡은 시연용 목업</span>
              </h3>
              {result.notices.length === 0 ? (
                <p className="mt-2 text-sm text-gray-500">아직 알림이 없어요.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {result.notices.map((n, i) => (
                    <li key={i} className={`rounded-xl border p-3 text-sm ${i === 0 ? "border-primary-200 bg-primary-50/60" : "border-gray-200"}`}>
                      <p className="text-gray-900">{noticeText(n.message, result.depot)}</p>
                      <p className="mt-1 text-xs text-gray-500">{new Date(n.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <Link href="/share?q=육아용품" className={`${primaryBtn} w-full`}>
              나눔터에서 육아용품 둘러보기
            </Link>
          </div>
        )}
      </div>
    </main>
  );
}
