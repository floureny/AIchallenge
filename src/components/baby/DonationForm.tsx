"use client";

// 모음터 › 개인 물품 등록. 물품 → 전달 방식 → 본인인증(가상) → 접수번호. 이후 반입·검수는 거점에서.
// 기부금품법상 '모집'이 아니라 주민의 '자발적 기탁 의사 접수'로 쓴다.
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { SubmitError } from "@/lib/gather";
import { PERSONAL_CATEGORIES, type PersonalItem } from "@/lib/personal-items";
import { supabase } from "@/lib/supabase";
import CaptchaField, { type CaptchaHandle } from "../CaptchaField";
import StepsProgress from "../gather/StepsProgress";
import PhotoUploader from "../PhotoUploader";
import { Breadcrumb, Field, Fieldset, inputCls, primaryBtn, secondaryBtn } from "../ui";
import VirtualAuth, { EMPTY_AUTH, type AuthValue } from "./VirtualAuth";

type ItemType = { code: string; accept_note: string; needs_check: boolean };
type Depot = { id: string; name: string; address: string; open_hours: string; org: string };

const CONDITIONS = [
  { value: "상", label: "상", desc: "흠집이 거의 없고 모든 기능이 정상" },
  { value: "중", label: "중", desc: "사용감·작은 흠집은 있지만 기능은 정상" },
  { value: "하", label: "하", desc: "파손이 있거나 수리가 필요" },
];

type Form = {
  model: string;
  made_year: string;
  condition: string;
  description: string;
  photos: string[];
  delivery: "dropoff" | "pickup";
  depot_id: string;
  address: string;
  pickup_time: string;
};
const EMPTY: Form = { model: "", made_year: "", condition: "", description: "", photos: [], delivery: "dropoff", depot_id: "", address: "", pickup_time: "" };

const chipCls = (on: boolean) =>
  `cursor-pointer rounded-full border px-3.5 py-1.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500 ${
    on ? "border-primary-500 bg-primary-50 font-semibold text-primary-800" : "border-gray-400 text-gray-700 hover:border-gray-500"
  }`;

export default function DonationForm() {
  const [types, setTypes] = useState<ItemType[]>([]);
  const [depots, setDepots] = useState<Depot[]>([]);
  const [auth, setAuth] = useState<AuthValue>(EMPTY_AUTH);
  const categoryParam = useSearchParams().get("category");
  const initialCategory = PERSONAL_CATEGORIES.find((c) => c.code === categoryParam);
  const [categoryCode, setCategoryCode] = useState(initialCategory?.code ?? "");
  const [item, setItem] = useState<PersonalItem | null>(initialCategory?.items.length === 1 ? initialCategory.items[0] : null);
  const [customItem, setCustomItem] = useState("");
  const [form, setForm] = useState<Form>(EMPTY);
  const [agree, setAgree] = useState({ privacy: false, notice: true });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<{ receipt: string; depot: Depot | undefined; delivery: Form["delivery"]; due: Date } | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  useEffect(() => {
    supabase.from("baby_item_types").select("code,accept_note,needs_check").order("sort").then(({ data }) => setTypes((data ?? []) as ItemType[]));
    supabase.from("baby_depots").select("id,name,address,open_hours,org").order("sort").then(({ data }) => setDepots((data ?? []) as Depot[]));
  }, []);

  const set = (k: keyof Form) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setForm((f) => ({ ...f, [k]: e.target.value }));
  const category = PERSONAL_CATEGORIES.find((c) => c.code === categoryCode);
  const type = types.find((t) => t.code === item?.typeCode);
  const depot = depots.find((d) => d.id === form.depot_id);

  if (done) {
    const due = done.due;
    return (
      <Shell>
        <div className="rounded-2xl border border-primary-200 bg-white p-6">
          <h1 className="text-xl font-bold text-gray-900">등록 신청이 접수됐어요</h1>
          <p className="mt-2 text-gray-600">
            {done.delivery === "dropoff" ? (
              <>
                <b>{due.getMonth() + 1}월 {due.getDate()}일까지</b> {done.depot?.name}에 물품과 접수번호를 가져다주세요. 기한이 지나면 접수가 자동으로 끝나요.
              </>
            ) : (
              <>{done.depot?.name}에서 수거 일정을 잡아 연락드려요.</>
            )}
          </p>
          <p className="mt-4 rounded-xl bg-primary-50 py-4 text-center font-mono text-3xl font-bold tracking-widest text-primary-800">{done.receipt}</p>
          {done.depot && (
            <p className="mt-2 text-center text-sm text-gray-600">
              📍 {done.depot.address} · {done.depot.open_hours}
            </p>
          )}
          <div className="mt-5">
            <StepsProgress current={0} />
          </div>
          <p className="mt-3 text-xs text-gray-600">거점에서 물품을 확인하고 담당자가 승인하면 나눔터에 등록돼요. 진행 상황과 이용 현황은 조회 화면에서 볼 수 있어요.</p>
          <div className="mt-6 flex flex-wrap gap-2">
            <button onClick={() => navigator.clipboard?.writeText(done.receipt)} className={secondaryBtn}>
              접수번호 복사
            </button>
            <Link href={`/gather/status?no=${done.receipt}`} className={primaryBtn}>
              진행 상황 보기
            </Link>
          </div>
        </div>
      </Shell>
    );
  }

  return (
    <Shell>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!item) return setError("등록할 품목을 골라 주세요.");
          if (!auth.verified) return setError("본인인증(내부 테스트용 가상 인증)을 먼저 해 주세요.");
          setSending(true);
          setError(null);
          try {
            const c = captchaRef.current;
            // 대여 품목(typeCode가 있는 품목, 모든 분류)은 기부로, 그 밖의 품목은 개인 물품으로 접수한다
            const target = item.typeCode
              ? { url: "/api/baby/donate", fields: { item_type: item.typeCode } }
              : { url: "/api/baby/goods", fields: { category: categoryCode, item_name: item.custom ? customItem : item.name } };
            const res = await fetch(target.url, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                form: { ...form, ...target.fields, name: auth.name, phone: auth.phone, verified: auth.verified, consents: agree },
                captchaToken: c?.token() ?? "",
                captchaAnswer: c?.answer() ?? "",
              }),
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new SubmitError(data.error ?? "신청 중 오류가 발생했어요.", Boolean(data.captcha));
            setDone({ receipt: data.receiptNo, depot, delivery: form.delivery, due: new Date(Date.now() + 14 * 86_400_000) });
            window.scrollTo({ top: 0 });
          } catch (err) {
            setError(err instanceof Error ? err.message : "신청 중 오류가 발생했어요.");
            if (!(err instanceof SubmitError) || err.captcha) captchaRef.current?.refresh();
          } finally {
            setSending(false);
          }
        }}
        className="space-y-7 rounded-2xl border border-gray-200 bg-white p-6"
      >
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-bold text-gray-900">개인 물품 등록 신청</h1>
            <span className="rounded-full bg-primary-100 px-2 py-0.5 text-xs font-semibold text-primary-800">자발적 기탁</span>
          </div>
          <p className="mt-1 text-sm text-gray-600">쓰지 않는 물품을 맡겨 주시면 검수를 거쳐 이웃이 나눔터에서 찾아 쓸 수 있어요. 개인정보는 신청할 때만 받고 나눔터에는 드러나지 않아요.</p>
        </div>

        <Fieldset title="1. 어떤 물품인가요?">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {PERSONAL_CATEGORIES.map((c) => (
              <label
                key={c.code}
                className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border-2 p-3 text-center text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500 ${
                  categoryCode === c.code ? "border-primary-500 bg-primary-50 font-semibold text-primary-800" : "border-gray-200 text-gray-700 hover:border-gray-300"
                }`}
              >
                <input
                  type="radio"
                  name="personal_category"
                  checked={categoryCode === c.code}
                  onChange={() => {
                    setCategoryCode(c.code);
                    // 기타 하나뿐인 분류는 바로 직접 입력으로
                    setItem(c.items.length === 1 ? c.items[0] : null);
                    setCustomItem("");
                    setError(null);
                  }}
                  className="sr-only"
                />
                <span className="text-2xl" aria-hidden>
                  {c.icon}
                </span>
                {c.label}
              </label>
            ))}
          </div>

          {category && (
            <>
              <div role="radiogroup" aria-label={`${category.label} 품목`} className="flex flex-wrap gap-2">
                {category.items.map((it) => (
                  <label key={it.name} className={chipCls(item?.name === it.name)}>
                    <input
                      type="radio"
                      name="personal_item"
                      checked={item?.name === it.name}
                      onChange={() => {
                        setItem(it);
                        setCustomItem("");
                        setError(null);
                      }}
                      className="sr-only"
                    />
                    {it.custom ? "기타 (직접 입력)" : it.name}
                  </label>
                ))}
              </div>

              {item?.custom && (
                <Field label="품목 이름" required>
                  <input required maxLength={50} value={customItem} onChange={(e) => setCustomItem(e.target.value)} placeholder="어떤 물품인지 적어 주세요" className={inputCls} />
                </Field>
              )}

              <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
                <p className="font-semibold">{category.label}에서 받지 않는 물품</p>
                <ul className="mt-1.5 list-disc space-y-0.5 pl-5">
                  {category.excluded.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
              </div>
            </>
          )}

          {type && (
            <p className="rounded-lg bg-success-50 p-2.5 text-sm text-success-700">
              ✓ 접수 기준: {type.accept_note}
              {type.needs_check && " · 담당자 확인 필요"}
            </p>
          )}

          <div className="grid gap-3 sm:grid-cols-[1fr_9rem]">
            <Field label="물품명·모델명">
              <input value={form.model} onChange={set("model")} placeholder="예) 휴대용 유모차 라이트폴드" className={inputCls} />
            </Field>
            <Field label="제조연도">
              <input inputMode="numeric" maxLength={4} value={form.made_year} onChange={(e) => setForm((f) => ({ ...f, made_year: e.target.value.replace(/\D/g, "") }))} placeholder="2022" className={inputCls} />
            </Field>
          </div>
          <div role="radiogroup" aria-label="물품 상태" className="grid gap-2 sm:grid-cols-3">
            {CONDITIONS.map((c) => (
              <label
                key={c.value}
                className={`cursor-pointer rounded-xl border-2 p-2.5 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500 ${form.condition === c.value ? "border-primary-500 bg-primary-50" : "border-gray-200"}`}
              >
                <input type="radio" name="condition" value={c.value} checked={form.condition === c.value} onChange={set("condition")} className="sr-only" />
                <b className="text-gray-900">상태 {c.label}</b>
                <span className="block text-xs text-gray-600">{c.desc}</span>
              </label>
            ))}
          </div>
          <Field label="설명">
            <textarea value={form.description} onChange={set("description")} rows={3} maxLength={1000} placeholder="예) 2년 썼어요. 바퀴 하나가 조금 삐걱거려요." className={inputCls} />
          </Field>
          <Field label="사진" hint="물품 전체와 손상 부위가 보이게 찍어 주세요. 사람 얼굴·주소·차량번호가 나오지 않게 해 주세요.">
            <PhotoUploader folder="submissions" value={form.photos} onChange={(photos) => setForm((f) => ({ ...f, photos }))} />
          </Field>
        </Fieldset>

        <Fieldset title="2. 어떻게 전달하실 건가요?">
          <div role="radiogroup" aria-label="전달 방식" className="grid gap-2 sm:grid-cols-2">
            {([
              ["dropoff", "🏠 거점에 직접 가져가기", "추가 정보 없이 접수번호만 보여 주세요"],
              ["pickup", "🚚 방문 수거 요청", "주소와 희망 시간을 받아요 (수거 후 파기)"],
            ] as const).map(([v, label, desc]) => (
              <label key={v} className={`cursor-pointer rounded-xl border-2 p-3 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-primary-500 ${form.delivery === v ? "border-primary-500 bg-primary-50" : "border-gray-200"}`}>
                <input type="radio" name="delivery" value={v} checked={form.delivery === v} onChange={set("delivery")} className="sr-only" />
                <b className="text-gray-900">{label}</b>
                <span className="block text-xs text-gray-600">{desc}</span>
              </label>
            ))}
          </div>
          <Field label={form.delivery === "dropoff" ? "가져갈 거점" : "담당 거점"} required>
            <select required value={form.depot_id} onChange={set("depot_id")} className={inputCls}>
              <option value="">선택</option>
              {depots.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · {d.open_hours}
                </option>
              ))}
            </select>
          </Field>
          {depot && <p className="text-xs text-gray-600">📍 {depot.address} · 관리 {depot.org}</p>}
          {form.delivery === "pickup" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="수거 주소" required>
                <input required value={form.address} onChange={set("address")} placeholder="가상 주소로 입력해 주세요" className={inputCls} />
              </Field>
              <Field label="희망 시간">
                <input value={form.pickup_time} onChange={set("pickup_time")} placeholder="예) 평일 오후 2~5시" className={inputCls} />
              </Field>
            </div>
          )}
        </Fieldset>

        <Fieldset title="3. 본인인증">
          <VirtualAuth value={auth} onChange={setAuth} />
        </Fieldset>

        <div className="space-y-2">
          <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
            <input type="checkbox" required checked={agree.privacy} onChange={(e) => setAgree((a) => ({ ...a, privacy: e.target.checked }))} className="mt-0.5" />
            <span>
              <span className="text-danger-500">[필수]</span> 등록 처리를 위한 개인정보(이름·휴대폰{form.delivery === "pickup" ? "·수거 주소" : ""}) 수집·이용에 동의합니다. 등록
              기록은 규정에 정한 기간 보관 후 파기하고, 수거 주소는 수거 후 바로 파기해요.
            </span>
          </label>
          <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
            <input type="checkbox" checked={agree.notice} onChange={(e) => setAgree((a) => ({ ...a, notice: e.target.checked }))} className="mt-0.5" />
            <span>[선택] 등록한 물품이 몇 가정에서 쓰였는지 알림을 받겠습니다.</span>
          </label>
        </div>

        <Fieldset title="자동 입력 방지">
          <CaptchaField ref={captchaRef} note="이미지의 글자를 입력해 주세요." />
        </Fieldset>

        {error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}
        <div className="flex gap-2">
          <Link href="/gather/new" className={`${secondaryBtn} py-3`}>
            취소
          </Link>
          <button disabled={sending} className={`${primaryBtn} flex-1 py-3 text-base`}>
            {sending ? "접수 중…" : "등록 신청하기"}
          </button>
        </div>
      </form>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { href: "/gather/new", label: "등록 신청" }, { label: "개인" }]} />
        <div className="mt-4">{children}</div>
      </div>
    </main>
  );
}
