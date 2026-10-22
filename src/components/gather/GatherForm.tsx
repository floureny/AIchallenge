"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import { CATEGORIES } from "@/lib/categories";
import { STATUS_STEPS, SubmitError, submitResource, type SubmissionInput } from "@/lib/gather";
import type { Category } from "@/lib/types";
import CaptchaField, { type CaptchaHandle } from "../CaptchaField";
import PhotoUploader from "../PhotoUploader";
import { Breadcrumb, Field, Fieldset, inputCls, primaryBtn, secondaryBtn } from "../ui";

const PROVIDER_TYPES = ["아파트 관리사무소", "교회·종교시설", "상가·빌딩", "학교", "공공기관", "기업", "비영리단체", "기타"];
const EMPTY: SubmissionInput = { category: "parking", name: "", address: "", provider: "", contact: "", photos: [] };

// 모음터: 등록 신청서
export default function GatherForm() {
  const [form, setForm] = useState<SubmissionInput>(EMPTY);
  const [free, setFree] = useState(true);
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  const set = (key: keyof SubmissionInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const isParking = form.category === "parking";

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { label: "등록 신청" }]} />

        {receipt ? (
          <div className="mt-4 rounded-2xl border border-primary-200 bg-white p-6">
            <h1 className="text-xl font-bold text-gray-900">신청이 접수되었어요</h1>
            <p className="mt-2 text-gray-600">아래 접수번호로 진행 상황을 확인할 수 있어요. 꼭 메모해 두세요.</p>
            <p className="mt-4 rounded-xl bg-primary-50 py-4 text-center font-mono text-3xl font-bold tracking-widest text-primary-800">
              {receipt}
            </p>
            <ol className="mt-5 grid gap-2 sm:grid-cols-4">
              {STATUS_STEPS.map((s, i) => (
                <li key={s.value} className={`rounded-lg p-2 text-center text-sm ${i === 0 ? "bg-primary-500 font-bold text-white" : "bg-gray-100 text-gray-600"}`}>
                  {i + 1}. {s.label}
                </li>
              ))}
            </ol>
            <div className="mt-6 flex flex-wrap gap-2">
              <button onClick={() => navigator.clipboard?.writeText(receipt)} className={secondaryBtn}>
                접수번호 복사
              </button>
              <button
                onClick={() => {
                  setReceipt(null);
                  setForm(EMPTY);
                  setAgree(false);
                  captchaRef.current?.refresh();
                }}
                className={secondaryBtn}
              >
                다른 자원 등록
              </button>
              <Link href="/gather" className={primaryBtn}>
                모음터 목록으로
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setSending(true);
              setError(null);
              try {
                const c = captchaRef.current;
                setReceipt(await submitResource({ ...form, fee: free ? "무료" : form.fee }, c?.token() ?? "", c?.answer() ?? ""));
                window.scrollTo({ top: 0 });
              } catch (err) {
                setError(err instanceof Error ? err.message : "신청 중 오류가 발생했어요.");
                // 보안문자는 한 번만 쓸 수 있으므로 실패하면 새로 받는다
                if (!(err instanceof SubmitError) || err.captcha) captchaRef.current?.refresh();
              } finally {
                setSending(false);
              }
            }}
            className="mt-4 space-y-6 rounded-2xl border border-gray-200 bg-white p-6"
          >
            <div>
              <h1 className="text-xl font-bold text-gray-900">자원 등록 신청</h1>
              <p className="mt-1 text-sm text-gray-600">
                <span className="text-danger-500">*</span> 표시는 필수 항목이에요. 신청 내용은 검토 후 나눔터에 표출돼요.
              </p>
            </div>

            <Fieldset title="어떤 자원인가요?">
              <div className="flex flex-wrap gap-2">
                {CATEGORIES.map((c) => (
                  <label
                    key={c.value}
                    className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
                      form.category === c.value ? "border-primary-500 bg-primary-50 text-primary-800" : "border-gray-300 text-gray-700"
                    }`}
                  >
                    <input
                      type="radio"
                      name="category"
                      value={c.value}
                      checked={form.category === c.value}
                      onChange={() => setForm((f) => ({ ...f, category: c.value as Category }))}
                      className="sr-only"
                    />
                    <span aria-hidden>{c.icon}</span>
                    {c.label}
                  </label>
                ))}
              </div>
              <Field label="자원 이름" required>
                <input
                  required
                  value={form.name}
                  onChange={set("name")}
                  placeholder={isParking ? "예) 행복교회 부설주차장" : "예) 3층 소회의실, 공구 세트"}
                  className={inputCls}
                />
              </Field>
            </Fieldset>

            <Fieldset title="사진">
              <PhotoUploader folder="submissions" value={form.photos ?? []} onChange={(photos) => setForm((f) => ({ ...f, photos }))} />
            </Fieldset>

            <Fieldset title="어디에 있나요?">
              <Field label="주소" required hint="도로명주소를 입력해 주세요. 지도 위치는 검토 단계에서 확인해요.">
                <input required value={form.address} onChange={set("address")} placeholder="예) 서울특별시 광진구 천호대로 632" className={inputCls} />
              </Field>
              <Field label="상세 위치">
                <input value={form.address_detail ?? ""} onChange={set("address_detail")} placeholder="예) 건물 뒤편 지상 주차장, 2층" className={inputCls} />
              </Field>
            </Fieldset>

            <Fieldset title="어떻게 이용하나요?">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label={isParking ? "개방 주차면수" : "수량"}>
                  <input type="number" min={1} value={form.capacity ?? ""} onChange={set("capacity")} placeholder={isParking ? "예) 20" : "예) 3"} className={inputCls} />
                </Field>
                <Field label="개방 시간">
                  <input value={form.open_hours ?? ""} onChange={set("open_hours")} placeholder="예) 평일 09:00~18:00, 일요일 제외" className={inputCls} />
                </Field>
              </div>
              <Field label="요금">
                <div className="flex items-center gap-3">
                  <label className="flex shrink-0 items-center gap-1.5 text-sm text-gray-700">
                    <input type="checkbox" checked={free} onChange={(e) => setFree(e.target.checked)} />
                    무료
                  </label>
                  {!free && <input value={form.fee ?? ""} onChange={set("fee")} placeholder="예) 1시간 1,000원" className={inputCls} />}
                </div>
              </Field>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="이용 대상">
                  <input value={form.target ?? ""} onChange={set("target")} placeholder="예) 누구나, 인근 주민" className={inputCls} />
                </Field>
                <Field label="이용 신청 방법">
                  <input value={form.apply_method ?? ""} onChange={set("apply_method")} placeholder="예) 관리사무소 방문, 전화 예약" className={inputCls} />
                </Field>
              </div>
              <Field label="설명">
                <textarea
                  value={form.description ?? ""}
                  onChange={set("description")}
                  rows={4}
                  maxLength={2000}
                  placeholder="이용 시 주의사항, 높이 제한, 대여 기간 등"
                  className={inputCls}
                />
              </Field>
            </Fieldset>

            <Fieldset title="관리주체">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="기관·단체 이름" required>
                  <input required value={form.provider} onChange={set("provider")} placeholder="예) 행복아파트 관리사무소" className={inputCls} />
                </Field>
                <Field label="유형">
                  <select value={form.provider_type ?? ""} onChange={set("provider_type")} className={inputCls}>
                    <option value="">선택</option>
                    {PROVIDER_TYPES.map((t) => (
                      <option key={t}>{t}</option>
                    ))}
                  </select>
                </Field>
              </div>
              <Field label="기관 대표 연락처" required hint="개인 휴대전화가 아닌 기관 대표번호를 적어 주세요. 승인 후 나눔터에 공개돼요.">
                <input required value={form.contact} onChange={set("contact")} placeholder="예) 02-123-4567" className={inputCls} />
              </Field>
            </Fieldset>

            <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
              <input type="checkbox" required checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-0.5" />
              입력한 내용(기관 이름·대표 연락처·사진 포함)이 승인 후 나눔터에 공개되는 것에 동의합니다. 개인정보는 입력하지 않았습니다.
            </label>

            <Fieldset title="자동 입력 방지">
              <CaptchaField ref={captchaRef} note="이미지의 글자를 입력해 주세요. 같은 접속지에서 하루 10건까지 신청할 수 있어요." />
            </Fieldset>

            {error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}

            <div className="flex gap-2">
              <Link href="/gather" className={`${secondaryBtn} py-3`}>
                취소
              </Link>
              <button disabled={sending} className={`${primaryBtn} flex-1 py-3 text-base`}>
                {sending ? "접수 중…" : "등록 신청하기"}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}
