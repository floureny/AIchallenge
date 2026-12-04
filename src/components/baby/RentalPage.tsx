"use client";

// 나눔터 › 물품 대여 신청 (육아용품·의류·도서·공구·캠핑·기타 대여 품목 공통). 기획안 Ⅵ: 검색은 익명, 신청할 때만 본인인증(가상) + 자격 확인 동의(가상).
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { fmtDay, RENTAL_STATUS, type Notice, type RentalStatus } from "@/lib/baby";
import { TRADE_ENABLED } from "@/lib/features";
import { SubmitError } from "@/lib/gather";
import { supabase } from "@/lib/supabase";
import CaptchaField, { type CaptchaHandle } from "../CaptchaField";
import { Breadcrumb, Field, Fieldset, inputCls, primaryBtn, secondaryBtn } from "../ui";
import { BabyStockSummary } from "./BabyStock";
import VirtualAuth, { EMPTY_AUTH, type AuthValue } from "./VirtualAuth";

type Depot = { id: string; name: string; org: string; address: string; open_hours: string; contact: string };
type ItemType = { code: string; name: string; icon: string; rental_days: number; extend_days: number; per_person: number; fee: string };
type Place = { resource_id: string; depot_id: string; depot_name: string; available: number; total: number; next_due: string | null };
type Rental = { rental_no: string; asset_no: string; item: string; depot: string; depot_address: string; open_hours: string; contact: string; start_date: string; due_date: string; extend_days: number };

const kstDate = (offset = 0) => new Date(Date.now() + 9 * 3600_000 + offset * 86_400_000).toISOString().slice(0, 10);

export default function RentalPage() {
  const sp = useSearchParams();
  const params = { d: sp.get("d") ?? "", t: sp.get("t") ?? "", no: sp.get("no") ?? "" };
  const [depot, setDepot] = useState<Depot | null>(null);
  const [type, setType] = useState<ItemType | null>(null);
  const [places, setPlaces] = useState<Place[] | null>(null);
  const [auth, setAuth] = useState<AuthValue>(EMPTY_AUTH);
  const [start, setStart] = useState(kstDate(1));
  const [agree, setAgree] = useState({ privacy: false, eligibility: false });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Rental | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  useEffect(() => {
    if (!params.d || !params.t) return;
    supabase.from("baby_depots").select("id,name,org,address,open_hours,contact").eq("id", params.d).maybeSingle().then(({ data }) => setDepot(data as Depot | null));
    supabase
      .from("baby_item_types")
      .select("code,name,icon,rental_days,extend_days,per_person,fee")
      .eq("code", params.t)
      .maybeSingle()
      .then(({ data }) => {
        setType(data as ItemType | null);
        if (data) supabase.rpc("baby_find", { p_item: data.code, p_sigungu: null }).then(({ data: rows }) => setPlaces((rows ?? []) as Place[]));
      });
  }, [params.d, params.t, done]);

  if (!params.d || !params.t) return <RentalLookup initial={params.no} />;

  const here = places?.find((p) => p.depot_id === params.d);
  const others = (places ?? []).filter((p) => p.depot_id !== params.d);

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/share?group=goods", label: "나눔터" }, { label: `${type?.name ?? "물품"} 대여 신청` }]} />

        {done ? (
          <div className="mt-4 rounded-2xl border border-primary-200 bg-white p-6">
            <h1 className="text-xl font-bold text-gray-900">대여 예약이 됐어요</h1>
            <p className="mt-2 text-gray-600">
              <b>{fmtDay(done.start_date)}</b>에 {done.depot}에서 대여번호를 보여 주고 받아 가세요. 반납 예정일은 <b>{fmtDay(done.due_date)}</b>이고 한 번 {done.extend_days}일 연장할 수 있어요.
            </p>
            <p className="mt-4 rounded-xl bg-primary-50 py-4 text-center font-mono text-3xl font-bold tracking-widest text-primary-800">{done.rental_no}</p>
            <dl className="mt-4 grid grid-cols-[6rem_1fr] gap-y-1 text-sm">
              <dt className="text-gray-500">물품</dt>
              <dd>
                {done.item} <span className="font-mono text-xs text-gray-500">{done.asset_no}</span>
              </dd>
              <dt className="text-gray-500">받는 곳</dt>
              <dd>
                {done.depot_address} · {done.open_hours}
              </dd>
              <dt className="text-gray-500">문의</dt>
              <dd>{done.contact}</dd>
            </dl>
            <div className="mt-6 flex flex-wrap gap-2">
              <Link href={`/share/rent?no=${done.rental_no}`} className={secondaryBtn}>
                대여 조회
              </Link>
              <Link href="/share?category=goods&sub=baby" className={primaryBtn}>
                나눔터로
              </Link>
            </div>
          </div>
        ) : (
          <div className="mt-4 space-y-4">
            <section className="rounded-2xl border border-gray-200 bg-white p-5">
              <p className="text-sm text-gray-500">{depot?.org ?? "…"}</p>
              <h1 className="mt-0.5 text-xl font-bold text-gray-900">
                <span aria-hidden>{type?.icon}</span> {type?.name ?? "…"} 대여 · {depot?.name ?? ""}
              </h1>
              <p className="text-sm text-gray-600">
                📍 {depot?.address} · {depot?.open_hours}
              </p>
              <div className="mt-3">{here ? <BabyStockSummary available={here.available} total={here.total} nextDue={here.next_due} big /> : <p className="text-sm text-gray-400">대여 현황 불러오는 중…</p>}</div>
              {type && (
                <dl className="mt-3 grid grid-cols-2 gap-2 text-sm sm:grid-cols-4">
                  <Rule label="대여 기간" value={`${type.rental_days}일`} />
                  <Rule label="연장" value={`1회 ${type.extend_days}일`} />
                  <Rule label="1인 대여" value={`${type.per_person}점`} />
                  <Rule label="이용료" value={type.fee} />
                </dl>
              )}
              <p className="mt-2 text-xs text-gray-500">소유 서울특별시 광진구 · 관리 {depot?.org} · 주민이 기부한 물품을 검수·소독해 빌려 드려요. (내부 테스트용 가상 데이터)</p>
            </section>

            {here && here.available === 0 ? (
              <section className="rounded-2xl border border-gray-200 bg-white p-5">
                <h2 className="font-bold text-gray-900">지금은 빌릴 수 있는 물품이 없어요</h2>
                <p className="mt-1 text-sm text-gray-600">{here.next_due ? `가장 빠른 반납 예정일은 ${fmtDay(here.next_due)}이에요. 그 뒤에 다시 확인해 주세요.` : "반납 예정 정보가 없어요."}</p>
                <ul className="mt-3 space-y-2">
                  {others
                    .filter((o) => o.available > 0)
                    .map((o) => (
                      <li key={o.depot_id}>
                        <Link href={`/share/rent?d=${o.depot_id}&t=${params.t}`} className="flex items-center justify-between rounded-xl border border-success-600 bg-success-50 p-3 text-sm hover:bg-success-100">
                          <span className="font-medium text-gray-900">{o.depot_name}</span>
                          <span className="font-semibold text-success-700">✓ 대여 가능 {o.available} →</span>
                        </Link>
                      </li>
                    ))}
                </ul>
                {TRADE_ENABLED && (
                  <Link
                    href={`/trade/new?kind=wanted&category=baby&title=${encodeURIComponent(`${type?.name ?? "육아용품"} 구해요`)}`}
                    className={`${secondaryBtn} mt-3 w-full`}
                  >
                    바꿈터에 &lsquo;구해요&rsquo; 글 올리기
                  </Link>
                )}
              </section>
            ) : (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  if (!auth.verified) return setError("본인인증(내부 테스트용 가상 인증)을 먼저 해 주세요.");
                  setSending(true);
                  setError(null);
                  try {
                    const c = captchaRef.current;
                    const res = await fetch("/api/baby/rent", {
                      method: "POST",
                      headers: { "Content-Type": "application/json" },
                      body: JSON.stringify({
                        form: { depot_id: params.d, item_type: params.t, start_date: start, name: auth.name, phone: auth.phone, verified: auth.verified, consents: agree },
                        captchaToken: c?.token() ?? "",
                        captchaAnswer: c?.answer() ?? "",
                      }),
                    });
                    const data = await res.json().catch(() => ({}));
                    if (!res.ok) throw new SubmitError(data.error ?? "신청 중 오류가 발생했어요.", Boolean(data.captcha));
                    setDone(data.rental);
                    window.scrollTo({ top: 0 });
                  } catch (err) {
                    setError(err instanceof Error ? err.message : "신청 중 오류가 발생했어요.");
                    if (!(err instanceof SubmitError) || err.captcha) captchaRef.current?.refresh();
                  } finally {
                    setSending(false);
                  }
                }}
                className="space-y-6 rounded-2xl border border-gray-200 bg-white p-5"
              >
                <h2 className="font-bold text-gray-900">대여 신청</h2>
                <Fieldset title="1. 본인인증">
                  <VirtualAuth value={auth} onChange={setAuth} />
                </Fieldset>
                <Fieldset title="2. 언제 받으실 건가요?">
                  <Field label="수령 희망일" hint="오늘부터 30일 안. 거점 운영일에 받아 가세요.">
                    <input type="date" value={start} min={kstDate()} max={kstDate(30)} onChange={(e) => setStart(e.target.value)} className={`${inputCls} sm:w-56`} />
                  </Field>
                </Fieldset>
                <Fieldset title="3. 자격 확인">
                  <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                    <input type="checkbox" checked={agree.eligibility} onChange={(e) => setAgree((a) => ({ ...a, eligibility: e.target.checked }))} className="mt-0.5" />
                    <span>
                      <span className="text-danger-500">[필수]</span> 거주지·자녀 연령·감면 대상 여부를 <b>행정정보 공동이용</b>으로 확인하는 데 동의합니다. 주민등록등본·신분증을 따로 내지 않아요.
                      <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">내부 테스트용 가상 동의</span>
                    </span>
                  </label>
                  <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                    <input type="checkbox" checked={agree.privacy} onChange={(e) => setAgree((a) => ({ ...a, privacy: e.target.checked }))} className="mt-0.5" />
                    <span>
                      <span className="text-danger-500">[필수]</span> 대여 처리를 위한 개인정보(이름·휴대폰) 수집·이용에 동의합니다. 검색 기록과는 연결하지 않아요.
                    </span>
                  </label>
                </Fieldset>
                <Fieldset title="자동 입력 방지">
                  <CaptchaField ref={captchaRef} note="이미지의 글자를 입력해 주세요." />
                </Fieldset>
                {error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
                <button disabled={sending || !agree.privacy || !agree.eligibility} className={`${primaryBtn} w-full py-3 text-base`}>
                  {sending ? "신청 중…" : "대여 신청하기"}
                </button>
              </form>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function Rule({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg bg-gray-50 p-2">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="font-medium text-gray-900">{value}</dd>
    </div>
  );
}

// 대여번호로 조회
type RentalInfo = { rental_no: string; status: RentalStatus; item: string; icon: string; asset_no: string; depot: string; depot_address: string; open_hours: string; start_date: string; due_date: string; extended: boolean; notices: Notice[] };

function RentalLookup({ initial }: { initial: string }) {
  const [no, setNo] = useState(initial.toUpperCase());
  const [query, setQuery] = useState(initial.toUpperCase());
  const [state, setState] = useState<{ key: string; value: RentalInfo | null } | null>(null);
  useEffect(() => {
    if (!query) return;
    let alive = true;
    supabase.rpc("baby_rental_status", { p_rental_no: query }).then(({ data }) => alive && setState({ key: query, value: (data as RentalInfo | null) ?? null }));
    return () => {
      alive = false;
    };
  }, [query]);
  const info = state?.key === query ? state.value : undefined;
  const lookup = (code: string) => setQuery(code.trim().toUpperCase());
  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-2xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/my", label: "내 신청·이용" }, { label: "대여 신청 조회" }]} />
        <h1 className="mt-4 text-xl font-bold text-gray-900">물품 대여 조회</h1>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            lookup(no);
          }}
          className="mt-3 flex gap-2"
        >
          <input value={no} onChange={(e) => setNo(e.target.value.toUpperCase())} placeholder="대여번호 (예: R8H2T61)" aria-label="대여번호" className={`${inputCls} font-mono uppercase`} />
          <button className="shrink-0 rounded-lg bg-gray-800 px-4 text-sm text-white">조회</button>
        </form>
        {info === null && <p className="mt-4 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">해당 대여번호를 찾을 수 없어요.</p>}
        {info && (
          <section className="mt-4 rounded-2xl border border-gray-200 bg-white p-5 text-sm">
            <div className="flex items-start justify-between">
              <h2 className="text-lg font-bold text-gray-900">
                {info.icon} {info.item} <span className="font-mono text-xs text-gray-500">{info.asset_no}</span>
              </h2>
              <span className={`rounded px-2 py-1 text-xs font-semibold ${RENTAL_STATUS[info.status].cls}`}>{RENTAL_STATUS[info.status].label}</span>
            </div>
            <p className="mt-1 text-gray-600">
              {info.depot} · 수령 {fmtDay(info.start_date)} · 반납 예정 {fmtDay(info.due_date)}
              {info.extended && " (연장됨)"}
            </p>
            <ul className="mt-3 space-y-2">
              {info.notices.map((n, i) => (
                <li key={i} className="rounded-xl border border-gray-200 p-3">
                  🔔 {n.message}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </main>
  );
}
