"use client";

// 내 신청 진행 조회: 육아용품 기부, 개인 물품, 기관 신청을 접수번호 하나로 찾는다
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ASSET_STATUS, DONATION_STATUS, donationStep, fmtDay, type AssetStatus, type DonationStatus, type Notice } from "@/lib/baby";
import { TRADE_ENABLED } from "@/lib/features";
import { formatDate } from "@/lib/format";
import { REGISTER_STEPS, STATUS_BADGE, submissionStep, type SubmissionStatus } from "@/lib/gather";
import { GOODS_STATUS, goodsStep, PERSONAL_CATEGORIES, type GoodsStatus } from "@/lib/personal-items";
import { supabase } from "@/lib/supabase";
import { Breadcrumb, inputCls, secondaryBtn } from "../ui";
import StepsProgress from "./StepsProgress";

type Donation = {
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
  asset_status: AssetStatus | null;
  notices: Notice[];
};

type Submission = {
  receipt_no: string;
  name: string;
  status: SubmissionStatus;
  review_note: string | null;
  created_at: string;
  reviewed_at: string | null;
};

type Goods = {
  receipt_no: string;
  category: string;
  item_name: string;
  model: string | null;
  depot: string;
  depot_address: string;
  depot_hours: string;
  delivery: "dropoff" | "pickup";
  status: GoodsStatus;
  created_at: string;
  expires_at: string;
  reject_reason: string | null;
  use_count: number;
  listed: boolean;
};

type Found = { kind: "donation"; value: Donation } | { kind: "goods"; value: Goods } | { kind: "org"; value: Submission } | null;
type Lookup = { key: string; found: Found; failed: boolean };

// 바꿈터를 끈 동안은 DB가 만든 불합격 안내 속 바꿈터 대목을 거점 반환 안내로 바꿔 보여 준다
const noticeText = (message: string, depot: string) =>
  TRADE_ENABLED ? message : message.replace(/ 돌려받으시거나 바꿈터 나눔 글로 이웃에게 넘길 수 있어요\.$/, ` ${depot}에서 돌려받으실 수 있어요.`);

async function find(key: string): Promise<Lookup> {
  const [donation, goods, submission] = await Promise.all([
    supabase.rpc("baby_donation_status", { p_receipt_no: key }),
    supabase.rpc("personal_goods_status", { p_receipt_no: key }),
    supabase.rpc("submission_status", { p_receipt_no: key }),
  ]);
  const donated = donation.data as Donation | null;
  const good = goods.data as Goods | null;
  const row = ((submission.data ?? []) as Submission[])[0];
  const found: Found = donated ? { kind: "donation", value: donated } : good ? { kind: "goods", value: good } : row ? { kind: "org", value: row } : null;
  // 하나라도 응답이 실패했고 찾지 못했다면 '없는 번호'라고 단정하지 않는다
  return { key, found, failed: !found && Boolean(donation.error || goods.error || submission.error) };
}

export default function StatusView() {
  const initial = (useSearchParams().get("no") ?? "").trim().toUpperCase();
  const [no, setNo] = useState(initial);
  const [query, setQuery] = useState(initial);
  const [state, setState] = useState<Lookup | null>(null);

  useEffect(() => {
    if (!query) return;
    let alive = true;
    find(query)
      .catch(() => ({ key: query, found: null, failed: true }))
      .then((result) => alive && setState(result));
    return () => {
      alive = false;
    };
  }, [query]);

  const loading = !!query && state?.key !== query;
  const current = state?.key === query ? state : null;

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-2xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { label: "내 신청 진행 조회" }]} />
        <h1 className="mt-4 text-xl font-bold text-gray-900 md:text-2xl">내 신청 진행 조회</h1>
        <p className="mt-1 text-sm text-gray-600">접수번호 하나로 진행 절차와 내 물품의 이용 현황을 함께 확인해요.</p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            setQuery(no.trim().toUpperCase());
          }}
          className="mt-3 flex gap-2"
        >
          <input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="접수번호" maxLength={12} aria-label="접수번호" className={`${inputCls} font-mono uppercase`} />
          <button className="shrink-0 rounded-lg bg-gray-800 px-4 text-sm text-white">조회</button>
        </form>

        <div aria-live="polite">
          {loading && <p className="py-8 text-center text-sm text-gray-500">조회 중…</p>}
          {current?.failed && <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">조회 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.</p>}
          {current && !current.failed && !current.found && <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">해당 접수번호를 찾을 수 없어요.</p>}
          {current?.found?.kind === "donation" && <DonationResult d={current.found.value} />}
          {current?.found?.kind === "goods" && <GoodsResult g={current.found.value} />}
          {current?.found?.kind === "org" && <OrgResult s={current.found.value} />}
        </div>
      </div>
    </main>
  );
}

function CurrentStep({ current }: { current: number }) {
  return (
    <>
      <div className="mt-5">
        <StepsProgress current={current} />
      </div>
      <p className="mt-4 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
        <b className="text-gray-900">{REGISTER_STEPS[current].label}</b> · {REGISTER_STEPS[current].desc}
      </p>
    </>
  );
}

function ProcessCard({ receipt, badge, title, sub, children }: { receipt: string; badge: { label: string; cls: string }; title: React.ReactNode; sub: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-gray-600">접수번호 {receipt}</p>
          <h2 className="mt-1 text-lg font-bold text-gray-900">{title}</h2>
          <p className="text-sm text-gray-600">{sub}</p>
        </div>
        <span className={`shrink-0 rounded px-2 py-1 text-xs font-semibold ${badge.cls}`}>{badge.label}</span>
      </div>
      <h3 className="mt-5 text-sm font-semibold text-primary-800">진행 절차</h3>
      {children}
    </section>
  );
}

function UsageCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-gray-200 bg-white p-5">
      <h3 className="font-bold text-gray-900">{title}</h3>
      {children}
    </section>
  );
}

function DonationResult({ d }: { d: Donation }) {
  const ended = d.status === "rejected" || d.status === "expired";
  return (
    <div className="mt-4 space-y-4">
      <ProcessCard
        receipt={d.receipt_no}
        badge={DONATION_STATUS[d.status]}
        title={
          <>
            <span aria-hidden>{d.icon}</span> {d.item}
            {d.model && <span className="ml-1 text-sm font-normal text-gray-600">{d.model}</span>}
          </>
        }
        sub={`${d.depot} · ${d.delivery === "dropoff" ? "거점 반입" : "방문 수거"}`}
      >
        {d.status === "rejected" ? (
          <div className="mt-3 rounded-xl bg-danger-50 p-3 text-sm text-danger-700">
            <b>대여 물품으로 등록하지 못했어요.</b> {d.reject_reason}
            {d.reject_kind === "other" ? (
              TRADE_ENABLED ? (
                <p className="mt-2 text-gray-700">
                  안전 문제가 아니어서 이웃에게 직접 나눌 수 있어요.{" "}
                  <Link
                    href={`/trade/new?kind=share&category=baby&title=${encodeURIComponent(`${d.item} 나눔해요`)}&body=${encodeURIComponent(`${d.model ?? d.item} 나눔해요. (모음터 접수번호 ${d.receipt_no})`)}`}
                    className="font-semibold text-primary-700 underline"
                  >
                    바꿈터 나눔 글로 올리기 →
                  </Link>
                </p>
              ) : (
                <p className="mt-2 text-gray-700">안전 문제가 아니어서 {d.depot}에서 물품을 돌려받으실 수 있어요.</p>
              )
            ) : (
              <p className="mt-1 text-gray-700">안전을 위해 다른 곳으로도 넘기지 않고 폐기를 안내드려요.</p>
            )}
          </div>
        ) : d.status === "expired" ? (
          <p className="mt-3 rounded-xl bg-gray-100 p-3 text-sm text-gray-700">반입 기한({fmtDay(d.expires_at)})이 지나 접수가 끝났어요. 다시 신청해 주세요.</p>
        ) : (
          <CurrentStep current={donationStep(d.status)} />
        )}
        {d.status === "submitted" && d.delivery === "dropoff" && (
          <p className="mt-3 rounded-lg bg-primary-50 p-3 text-sm text-primary-900">
            📍 <b>{fmtDay(d.expires_at)}까지</b> {d.depot}에 가져다주세요(운영 {d.depot_hours}). {d.depot_address}
          </p>
        )}
      </ProcessCard>

      {!ended && (
        <UsageCard title="내 물품 이용 현황">
          {d.asset_no ? (
            <dl className="mt-3 grid gap-3 sm:grid-cols-3">
              <div className="rounded-xl bg-primary-50 p-3">
                <dt className="text-sm text-gray-700">빌려 쓴 가정</dt>
                {/* rental_count는 반납까지 끝난 횟수. 알림·내 신청 화면과 같게 지금 빌려 쓰는 가정도 센다 */}
                <dd className="mt-0.5 text-2xl font-bold tabular-nums text-primary-800">{((d.rental_count ?? 0) + (d.asset_status === "rented" ? 1 : 0)).toLocaleString()}가정</dd>
                {d.asset_status === "rented" && <p className="mt-0.5 text-xs text-gray-600">지금 빌려 쓰는 1가정 포함</p>}
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <dt className="text-sm text-gray-700">지금 상태</dt>
                <dd className="mt-1 font-semibold text-gray-900">{d.asset_status ? ASSET_STATUS[d.asset_status].label : "-"}</dd>
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <dt className="text-sm text-gray-700">물품번호</dt>
                <dd className="mt-1 font-mono font-semibold text-gray-900">{d.asset_no}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-gray-600">등록이 끝나면 몇 가정이 빌려 썼는지와 지금 상태를 여기에서 보여 드려요.</p>
          )}
        </UsageCard>
      )}

      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <h3 className="flex items-center gap-2 font-bold text-gray-900">
          🔔 알림 <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">문자·알림톡은 내부 테스트용 목업</span>
        </h3>
        {d.notices.length === 0 ? (
          <p className="mt-2 text-sm text-gray-600">아직 알림이 없어요.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {d.notices.map((n, i) => (
              <li key={i} className={`rounded-xl border p-3 text-sm ${i === 0 ? "border-primary-200 bg-primary-50/60" : "border-gray-200"}`}>
                <p className="text-gray-900">{noticeText(n.message, d.depot)}</p>
                <p className="mt-1 text-xs text-gray-600">{new Date(n.at).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" })}</p>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function GoodsResult({ g }: { g: Goods }) {
  const category = PERSONAL_CATEGORIES.find((c) => c.code === g.category);
  const ended = g.status === "rejected" || g.status === "expired";
  return (
    <div className="mt-4 space-y-4">
      <ProcessCard
        receipt={g.receipt_no}
        badge={GOODS_STATUS[g.status]}
        title={
          <>
            <span aria-hidden>{category?.icon ?? "📦"}</span> {g.item_name}
            {g.model && <span className="ml-1 text-sm font-normal text-gray-600">{g.model}</span>}
          </>
        }
        sub={`${g.depot} · ${g.delivery === "dropoff" ? "거점 반입" : "방문 수거"}`}
      >
        {g.status === "rejected" ? (
          <p className="mt-3 rounded-xl bg-danger-50 p-3 text-sm text-danger-700">반려되었어요{g.reject_reason ? `: ${g.reject_reason}` : "."}</p>
        ) : g.status === "expired" ? (
          <p className="mt-3 rounded-xl bg-gray-100 p-3 text-sm text-gray-700">반입 기한({fmtDay(g.expires_at)})이 지나 접수가 끝났어요. 다시 신청해 주세요.</p>
        ) : (
          <CurrentStep current={goodsStep(g.status)} />
        )}
        {g.status === "submitted" && g.delivery === "dropoff" && (
          <p className="mt-3 rounded-lg bg-primary-50 p-3 text-sm text-primary-900">
            📍 <b>{fmtDay(g.expires_at)}까지</b> {g.depot}에 가져다주세요(운영 {g.depot_hours}). {g.depot_address}
          </p>
        )}
      </ProcessCard>

      {!ended && (
        <UsageCard title="내 물품 이용 현황">
          {g.status === "published" ? (
            <dl className="mt-3 grid gap-3 sm:grid-cols-2">
              <div className="rounded-xl bg-primary-50 p-3">
                <dt className="text-sm text-gray-700">이웃이 이용한 횟수</dt>
                <dd className="mt-0.5 text-2xl font-bold tabular-nums text-primary-800">{g.use_count.toLocaleString()}회</dd>
              </div>
              <div className="rounded-xl bg-gray-50 p-3">
                <dt className="text-sm text-gray-700">지금 상태</dt>
                <dd className="mt-1 font-semibold text-gray-900">{g.listed ? "나눔터 표출 중" : "표출 중지"}</dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-gray-600">등록이 끝나면 이웃이 몇 번 이용했는지 여기에서 보여 드려요.</p>
          )}
        </UsageCard>
      )}
    </div>
  );
}

function OrgResult({ s }: { s: Submission }) {
  return (
    <div className="mt-4 space-y-4">
      <ProcessCard receipt={s.receipt_no} badge={STATUS_BADGE[s.status]} title={s.name} sub={`기관·단체 등록 · 접수일 ${formatDate(s.created_at)}`}>
        {s.status === "rejected" ? (
          <p className="mt-3 rounded-xl bg-danger-50 p-3 text-sm text-danger-700">반려되었어요{s.review_note ? `: ${s.review_note}` : "."}</p>
        ) : (
          <>
            <CurrentStep current={submissionStep(s.status)} />
            {s.review_note && <p className="mt-3 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">검수 의견: {s.review_note}</p>}
          </>
        )}
      </ProcessCard>

      {s.status !== "rejected" && (
        <UsageCard title="내 자원 이용 현황">
          {s.status === "published" ? (
            <>
              <p className="mt-2 text-sm text-gray-700">나눔터에 표출되고 있어요. 열람·예약 이동 횟수 집계는 준비 중이에요.</p>
              <Link href={`/share?q=${encodeURIComponent(s.name)}`} className={`${secondaryBtn} mt-3`}>
                나눔터에서 보기 →
              </Link>
            </>
          ) : (
            <p className="mt-2 text-sm text-gray-600">등록이 끝나면 나눔터에서 이웃이 찾을 수 있고, 이용 현황을 여기에서 안내해요.</p>
          )}
        </UsageCard>
      )}
    </div>
  );
}
