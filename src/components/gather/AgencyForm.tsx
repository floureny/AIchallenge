"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import {
  FEE_TYPES,
  isOfficialEmail,
  LINK_METHODS,
  MAX_FILES,
  MAX_SERVICES,
  SERVICE_TYPES,
  submitAgencyApplication,
  uploadAgencyFile,
  type AgencyApplicationInput,
  type AgencyService,
  type LinkMethod,
} from "@/lib/agency";
import { SIDO_LIST } from "@/lib/categories";
import { STATUS_STEPS, SubmitError } from "@/lib/gather";
import CaptchaField, { type CaptchaHandle } from "../CaptchaField";
import { Breadcrumb, Field, Fieldset, inputCls, primaryBtn, secondaryBtn } from "../ui";

const NEW_SERVICE: AgencyService = { type: "parking", name: "", url: "", fee: "" };
const EMPTY: AgencyApplicationInput = {
  sido: "",
  agency: "",
  department: "",
  manager_name: "",
  phone: "",
  email: "",
  services: [NEW_SERVICE],
  link_methods: ["link"],
  files: [],
};

const BENEFITS = [
  { icon: "🔎", title: "한곳에서 검색", desc: "시민이 나눔터 지도와 AI 검색에서 귀 기관의 주차장·공간·물품을 찾아요." },
  { icon: "↗️", title: "예약은 기관 누리집에서", desc: "서로서로는 안내만 하고, 예약 버튼을 누르면 기관 예약 시스템으로 바로 이동해요." },
  { icon: "📊", title: "수요 파악", desc: "주민들이 무엇을 찾는지, 찾았는데 없던 자원은 무엇인지 홈 대시보드에서 볼 수 있어요." },
];

// 모음터: 지자체 담당자용 서비스 등록 신청서
export default function AgencyForm() {
  const [form, setForm] = useState<AgencyApplicationInput>(EMPTY);
  const [agreePrivacy, setAgreePrivacy] = useState(false);
  const [agreePublish, setAgreePublish] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  const set = (key: keyof AgencyApplicationInput) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));
  const setService = (i: number, patch: Partial<AgencyService>) =>
    setForm((f) => ({ ...f, services: f.services.map((s, j) => (j === i ? { ...s, ...patch } : s)) }));
  const toggleMethod = (m: LinkMethod) =>
    setForm((f) => ({
      ...f,
      link_methods: f.link_methods.includes(m) ? f.link_methods.filter((x) => x !== m) : [...f.link_methods, m],
    }));
  const has = (m: LinkMethod) => form.link_methods.includes(m);
  const emailWarning = form.email.includes("@") && !isOfficialEmail(form.email);

  const reset = () => {
    setReceipt(null);
    setForm(EMPTY);
    setAgreePrivacy(false);
    setAgreePublish(false);
    captchaRef.current?.refresh();
  };

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { label: "지자체 서비스 등록" }]} />

        {receipt ? (
          <div className="mt-4 rounded-2xl border border-primary-200 bg-white p-6">
            <h1 className="text-xl font-bold text-gray-900">서비스 등록 신청이 접수되었어요</h1>
            <p className="mt-2 text-gray-600">
              서로서로 운영팀이 누리집 주소와 자원 정보를 확인한 뒤, 적어 주신 업무 이메일이나 전화로 연락드려요. 아래 접수번호로 진행 상황도 확인할
              수 있어요.
            </p>
            <p className="mt-4 rounded-xl bg-primary-50 py-4 text-center font-mono text-3xl font-bold tracking-widest text-primary-800">{receipt}</p>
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
              <button onClick={reset} className={secondaryBtn}>
                다른 서비스 신청
              </button>
              <Link href="/gather" className={primaryBtn}>
                모음터로
              </Link>
            </div>
          </div>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (has("file") && form.files.length === 0) {
                setError("'자원 목록 파일 제출'을 고르셨다면 파일을 올려 주세요.");
                return;
              }
              setSending(true);
              setError(null);
              try {
                const c = captchaRef.current;
                const input = { ...form, files: has("file") ? form.files : [] };
                setReceipt(await submitAgencyApplication(input, c?.token() ?? "", c?.answer() ?? ""));
                window.scrollTo({ top: 0 });
              } catch (err) {
                setError(err instanceof Error ? err.message : "신청 중 오류가 발생했어요.");
                // 보안문자는 한 번만 쓸 수 있으므로 실패하면 새로 받는다
                if (!(err instanceof SubmitError) || err.captcha) captchaRef.current?.refresh();
              } finally {
                setSending(false);
              }
            }}
            className="mt-4 space-y-8 rounded-2xl border border-gray-200 bg-white p-6"
          >
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold text-gray-900">지자체 서비스 등록 신청</h1>
                <span className="rounded-full bg-secondary-50 px-2 py-0.5 text-xs font-semibold text-secondary-700">지자체 담당자용</span>
              </div>
              <p className="mt-1 text-sm text-gray-600">
                기관이 운영하는 공영주차장, 공공시설 대여, 물품 대여 예약 시스템을 서로서로에 연결해 주민이 쉽게 찾아 이용하게 해요.{" "}
                <span className="text-danger-500">*</span> 표시는 필수 항목이에요.
              </p>
              <ul className="mt-4 grid gap-2 sm:grid-cols-3">
                {BENEFITS.map((b) => (
                  <li key={b.title} className="rounded-xl bg-gray-50 p-3 text-sm">
                    <p className="font-semibold text-gray-900">
                      <span aria-hidden>{b.icon}</span> {b.title}
                    </p>
                    <p className="mt-1 text-xs text-gray-600">{b.desc}</p>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-gray-500">
                아파트·교회·상가 등 민간 자원은{" "}
                <Link href="/gather/new" className="text-primary-600 hover:underline">
                  민간 자원 등록 신청
                </Link>
                으로 신청해 주세요.
              </p>
            </div>

            <Fieldset title="1. 신청 기관">
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="시·도" required>
                  <select required value={form.sido} onChange={set("sido")} className={inputCls}>
                    <option value="">선택</option>
                    {SIDO_LIST.map((s) => (
                      <option key={s}>{s}</option>
                    ))}
                  </select>
                </Field>
                <Field label="시·군·구" hint="시·도 본청에서 신청하면 비워 두세요.">
                  <input value={form.sigungu ?? ""} onChange={set("sigungu")} placeholder="예) 광진구" className={inputCls} />
                </Field>
              </div>
              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="기관명" required>
                  <input required value={form.agency} onChange={set("agency")} placeholder="예) 서울특별시 광진구청" className={inputCls} />
                </Field>
                <Field label="담당 부서" required>
                  <input required value={form.department} onChange={set("department")} placeholder="예) 교통행정과 주차관리팀" className={inputCls} />
                </Field>
              </div>
            </Fieldset>

            <Fieldset title="2. 담당자 (공개되지 않아요)">
              <div className="grid gap-4 sm:grid-cols-3">
                <Field label="이름" required>
                  <input required value={form.manager_name} onChange={set("manager_name")} placeholder="예) 홍길동" className={inputCls} />
                </Field>
                <Field label="업무 전화" required>
                  <input required type="tel" value={form.phone} onChange={set("phone")} placeholder="예) 02-450-0000" className={inputCls} />
                </Field>
                <Field label="업무 이메일" required>
                  <input required type="email" value={form.email} onChange={set("email")} placeholder="예) hong@korea.kr" className={inputCls} />
                </Field>
              </div>
              <p className={`text-xs ${emailWarning ? "text-secondary-700" : "text-gray-500"}`}>
                {emailWarning
                  ? "공공기관 메일(korea.kr, ○○.go.kr)이 아니면 담당자 확인 절차가 추가돼 검토가 늦어질 수 있어요."
                  : "공공기관 메일(korea.kr, ○○.go.kr)로 적어 주시면 담당자 확인이 빨라요."}
              </p>
            </Fieldset>

            <Fieldset title="3. 연결할 서비스">
              <p className="-mt-1 text-sm text-gray-600">
                예약 누리집이 서비스마다 다르면 각각 추가해 주세요. 하나의 통합예약 누리집이면 하나만 적어도 돼요.
              </p>
              <ol className="space-y-4">
                {form.services.map((s, i) => {
                  const type = SERVICE_TYPES.find((t) => t.value === s.type)!;
                  return (
                    <li key={i} className="rounded-xl border border-gray-300 p-4">
                      <div className="mb-3 flex items-center justify-between">
                        <h3 className="font-semibold text-gray-900">서비스 {i + 1}</h3>
                        {form.services.length > 1 && (
                          <button
                            type="button"
                            onClick={() => setForm((f) => ({ ...f, services: f.services.filter((_, j) => j !== i) }))}
                            className="text-sm text-gray-500 hover:text-danger-600"
                          >
                            삭제
                          </button>
                        )}
                      </div>
                      <div className="space-y-3">
                        <div role="radiogroup" aria-label={`서비스 ${i + 1} 종류`} className="flex flex-wrap gap-2">
                          {SERVICE_TYPES.map((t) => (
                            <label
                              key={t.value}
                              className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm ${
                                s.type === t.value ? "border-primary-500 bg-primary-50 text-primary-800" : "border-gray-300 text-gray-700"
                              }`}
                            >
                              <input
                                type="radio"
                                name={`service-type-${i}`}
                                checked={s.type === t.value}
                                onChange={() => setService(i, { type: t.value })}
                                className="sr-only"
                              />
                              <span aria-hidden>{t.icon}</span>
                              {t.label}
                            </label>
                          ))}
                        </div>
                        <Field label="서비스 이름" required>
                          <input
                            required
                            value={s.name}
                            onChange={(e) => setService(i, { name: e.target.value })}
                            placeholder={type.example}
                            className={inputCls}
                          />
                        </Field>
                        <Field label="예약·안내 누리집 주소" required hint="시민이 '예약하기'를 누르면 이동할 주소예요.">
                          <input
                            required
                            type="url"
                            value={s.url}
                            onChange={(e) => setService(i, { url: e.target.value })}
                            placeholder="https://"
                            className={inputCls}
                          />
                        </Field>
                        <div className="grid gap-4 sm:grid-cols-3">
                          <Field label={s.type === "parking" ? "주차장 수" : s.type === "goods" ? "물품 종류 수" : "시설·자원 수"}>
                            <input
                              inputMode="numeric"
                              value={s.resource_count ?? ""}
                              onChange={(e) => setService(i, { resource_count: e.target.value.replace(/[^0-9]/g, "") })}
                              placeholder="대략, 예) 12"
                              className={inputCls}
                            />
                          </Field>
                          <Field label="요금">
                            <select value={s.fee ?? ""} onChange={(e) => setService(i, { fee: e.target.value as AgencyService["fee"] })} className={inputCls}>
                              <option value="">선택</option>
                              {FEE_TYPES.map((f) => (
                                <option key={f.value} value={f.value}>
                                  {f.label}
                                </option>
                              ))}
                            </select>
                          </Field>
                          <Field label="이용 대상">
                            <input
                              value={s.target ?? ""}
                              onChange={(e) => setService(i, { target: e.target.value })}
                              placeholder="예) 누구나, 구민 우선"
                              className={inputCls}
                            />
                          </Field>
                        </div>
                        <Field label="간단한 설명">
                          <textarea
                            value={s.description ?? ""}
                            onChange={(e) => setService(i, { description: e.target.value })}
                            rows={2}
                            maxLength={1000}
                            placeholder="이용 방법, 회원가입 필요 여부, 운영 시간 등"
                            className={inputCls}
                          />
                        </Field>
                      </div>
                    </li>
                  );
                })}
              </ol>
              {form.services.length < MAX_SERVICES && (
                <button
                  type="button"
                  onClick={() => setForm((f) => ({ ...f, services: [...f.services, { ...NEW_SERVICE, type: "space" }] }))}
                  className="w-full rounded-xl border-2 border-dashed border-gray-400 py-3 text-sm font-medium text-gray-700 hover:border-primary-500 hover:text-primary-600"
                >
                  ＋ 서비스 추가 ({form.services.length}/{MAX_SERVICES})
                </button>
              )}
            </Fieldset>

            <Fieldset title="4. 자원 정보 연동 방법">
              <p className="-mt-1 text-sm text-gray-600">여러 개 고를 수 있어요. 목록이나 API를 주시면 시설 하나하나가 지도와 검색에 나와요.</p>
              <div className="space-y-2">
                {LINK_METHODS.map((m) => (
                  <label
                    key={m.value}
                    className={`flex cursor-pointer items-start gap-3 rounded-xl border p-3 ${
                      has(m.value) ? "border-primary-500 bg-primary-50" : "border-gray-300"
                    }`}
                  >
                    <input type="checkbox" checked={has(m.value)} onChange={() => toggleMethod(m.value)} className="mt-1" />
                    <span>
                      <span className="block text-sm font-semibold text-gray-900">{m.label}</span>
                      <span className="block text-xs text-gray-600">{m.desc}</span>
                    </span>
                  </label>
                ))}
              </div>
              {form.link_methods.length === 0 && <p className="text-xs text-danger-600">연동 방법을 하나 이상 골라 주세요.</p>}

              {has("file") && (
                <div className="rounded-xl bg-gray-50 p-4">
                  <FileUploader value={form.files} onChange={(files) => setForm((f) => ({ ...f, files }))} />
                </div>
              )}
              {has("api") && (
                <div className="space-y-3 rounded-xl bg-gray-50 p-4">
                  <Field label="Open API·데이터셋 주소" required hint="공공데이터포털 데이터셋 페이지나 API 명세서 주소를 적어 주세요.">
                    <input required type="url" value={form.api_url ?? ""} onChange={set("api_url")} placeholder="https://www.data.go.kr/data/..." className={inputCls} />
                  </Field>
                  <Field label="연동 참고 사항">
                    <textarea
                      value={form.api_note ?? ""}
                      onChange={set("api_note")}
                      rows={2}
                      maxLength={1000}
                      placeholder="인증키 발급 방법, 갱신 주기, 실시간 빈자리 제공 여부 등"
                      className={inputCls}
                    />
                  </Field>
                </div>
              )}
            </Fieldset>

            <Fieldset title="5. 하고 싶은 말">
              <textarea
                value={form.memo ?? ""}
                onChange={set("memo")}
                rows={3}
                maxLength={2000}
                aria-label="하고 싶은 말"
                placeholder="공개 희망 일정, 표출하지 않을 시설, 문의 사항 등"
                className={inputCls}
              />
            </Fieldset>

            <div className="space-y-2">
              <details className="rounded-lg border border-gray-200 p-3 text-sm text-gray-700">
                <summary className="cursor-pointer font-medium">개인정보 수집·이용 안내</summary>
                <dl className="mt-2 grid grid-cols-[6rem_1fr] gap-1 text-xs text-gray-600">
                  <dt className="font-semibold">수집 항목</dt>
                  <dd>담당자 이름, 업무 전화, 업무 이메일</dd>
                  <dt className="font-semibold">이용 목적</dt>
                  <dd>신청 내용 확인, 검토 결과 안내, 등록 자원 정보 갱신 요청</dd>
                  <dt className="font-semibold">보유 기간</dt>
                  <dd>서비스 연결 해지 또는 반려 후 1년</dd>
                </dl>
                <p className="mt-2 text-xs text-gray-500">동의하지 않을 수 있으나, 이 경우 신청을 접수할 수 없어요.</p>
              </details>
              <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                <input type="checkbox" required checked={agreePrivacy} onChange={(e) => setAgreePrivacy(e.target.checked)} className="mt-0.5" />
                <span>
                  <span className="text-danger-500">[필수]</span> 담당자 개인정보 수집·이용에 동의합니다.
                </span>
              </label>
              <label className="flex items-start gap-2 rounded-lg bg-gray-50 p-3 text-sm text-gray-700">
                <input type="checkbox" required checked={agreePublish} onChange={(e) => setAgreePublish(e.target.checked)} className="mt-0.5" />
                <span>
                  <span className="text-danger-500">[필수]</span> 기관명과 서비스 정보(이름·누리집 주소·자원 목록)가 승인 후 나눔터와 AI 검색에 공개되는 것에
                  동의하며, 신청자는 해당 서비스의 담당자이거나 담당 부서의 허락을 받았습니다.
                </span>
              </label>
            </div>

            <Fieldset title="자동 입력 방지">
              <CaptchaField ref={captchaRef} note="이미지의 글자를 입력해 주세요. 같은 접속지에서 하루 5건까지 신청할 수 있어요." />
            </Fieldset>

            {error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}

            <div className="flex gap-2">
              <Link href="/gather" className={`${secondaryBtn} py-3`}>
                취소
              </Link>
              <button disabled={sending || form.link_methods.length === 0} className={`${primaryBtn} flex-1 py-3 text-base`}>
                {sending ? "접수 중…" : "서비스 등록 신청하기"}
              </button>
            </div>
          </form>
        )}
      </div>
    </main>
  );
}

// 자원 목록 파일(엑셀·CSV) 첨부: 고르는 즉시 비공개 저장소에 올린다
function FileUploader({ value, onChange }: { value: AgencyApplicationInput["files"]; onChange: (files: AgencyApplicationInput["files"]) => void }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const room = MAX_FILES - value.length;
    if (files.length > room) setError(`파일은 ${MAX_FILES}개까지 올릴 수 있어요.`);
    setUploading(true);
    const done = [];
    for (const f of Array.from(files).slice(0, room)) {
      try {
        done.push(await uploadAgencyFile(f));
      } catch (e) {
        setError(e instanceof Error ? e.message : "파일을 올리지 못했어요.");
      }
    }
    setUploading(false);
    onChange([...value, ...done]);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div>
      <p className="text-sm font-medium text-gray-700">
        자원 목록 파일<span className="ml-0.5 text-danger-500">*</span>
      </p>
      <p className="mt-0.5 text-xs text-gray-500">
        자원 이름, 주소, 수량(주차면수), 운영 시간, 요금, 예약 주소 열이 있으면 좋아요. 양식은 자유예요.
      </p>
      {value.length > 0 && (
        <ul className="mt-2 space-y-1">
          {value.map((f) => (
            <li key={f.path} className="flex items-center justify-between rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm">
              <span className="truncate">
                📄 {f.name} <span className="text-xs text-gray-500">({Math.max(1, Math.round(f.size / 1024)).toLocaleString()}KB)</span>
              </span>
              <button
                type="button"
                onClick={() => onChange(value.filter((x) => x.path !== f.path))}
                aria-label={`${f.name} 빼기`}
                className="ml-2 shrink-0 text-gray-500 hover:text-danger-600"
              >
                ✕
              </button>
            </li>
          ))}
        </ul>
      )}
      {value.length < MAX_FILES && (
        <button type="button" disabled={uploading} onClick={() => inputRef.current?.click()} className={`${secondaryBtn} mt-2`}>
          {uploading ? "올리는 중…" : `파일 선택 (${value.length}/${MAX_FILES})`}
        </button>
      )}
      <input
        ref={inputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        multiple
        className="sr-only"
        onChange={(e) => add(e.target.files)}
        aria-label="자원 목록 파일 선택"
      />
      <p className="mt-1 text-xs text-gray-500">xlsx·xls·csv, 파일당 10MB, 최대 {MAX_FILES}개. 올린 파일은 공개되지 않고 운영팀만 볼 수 있어요.</p>
      {error && <p className="mt-1 text-xs text-danger-600">{error}</p>}
    </div>
  );
}
