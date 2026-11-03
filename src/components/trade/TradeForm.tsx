"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { SIDO_LIST } from "@/lib/categories";
import { createTradePost, TRADE_CATEGORIES, TRADE_KINDS, TradeError, type TradeCategory, type TradeKind } from "@/lib/trade";
import CaptchaField, { type CaptchaHandle } from "../CaptchaField";
import PhotoUploader from "../PhotoUploader";
import { Breadcrumb, Field, Fieldset, inputCls, primaryBtn, secondaryBtn } from "../ui";

type FormState = {
  kind: TradeKind;
  category: TradeCategory;
  title: string;
  body: string;
  want_item: string;
  sido: string;
  sigungu: string;
  dong: string;
  nickname: string;
  password: string;
  photos: string[];
};

const EMPTY: FormState = {
  kind: "share",
  category: "baby",
  title: "",
  body: "",
  want_item: "",
  sido: "",
  sigungu: "",
  dong: "",
  nickname: "",
  password: "",
  photos: [],
};

// 전화번호·계좌번호처럼 보이는 글은 올리기 전에 한 번 더 확인
const looksPersonal = (s: string) => /01[016789][-\s.]?\d{3,4}[-\s.]?\d{4}|\d{2,6}-\d{2,6}-\d{2,8}/.test(s);

export default function TradeForm() {
  const router = useRouter();
  // 다른 화면에서 넘어온 내용 미리 채우기 (예: AI 검색 '구해요', 모음터 불합격 물품 '나눔')
  const q = useSearchParams();
  const [f, setF] = useState<FormState>(() => {
    const kind = TRADE_KINDS.find((k) => k.value === q.get("kind"))?.value;
    const category = TRADE_CATEGORIES.find((c) => c.value === q.get("category"))?.value;
    const title = q.get("title")?.slice(0, 60);
    const body = q.get("body")?.slice(0, 3000);
    return { ...EMPTY, ...(kind && { kind }), ...(category && { category }), ...(title && { title }), ...(body && { body }) };
  });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const captchaRef = useRef<CaptchaHandle>(null);

  const set = (key: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
    setF((s) => ({ ...s, [key]: e.target.value }));

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/trade", label: "바꿈터" }, { label: "글쓰기" }]} />
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (looksPersonal(`${f.title} ${f.body}`) && !confirm("글에 전화번호나 계좌번호로 보이는 내용이 있어요. 개인정보는 댓글로도 공개되니 빼는 것을 권해요. 그대로 올릴까요?")) {
              return;
            }
            setSending(true);
            setError(null);
            try {
              const c = captchaRef.current;
              const { id } = await createTradePost(
                { ...f, want_item: f.kind === "exchange" ? f.want_item : "" },
                c?.token() ?? "",
                c?.answer() ?? "",
              );
              router.push(`/trade/${id}`);
            } catch (err) {
              setError(err instanceof Error ? err.message : "글을 올리지 못했어요.");
              if (!(err instanceof TradeError) || err.captcha) captchaRef.current?.refresh();
              setSending(false);
            }
          }}
          className="mt-4 space-y-6 rounded-2xl border border-gray-200 bg-white p-6"
        >
          <div>
            <h1 className="text-xl font-bold text-gray-900">바꿈터 글쓰기</h1>
            <p className="mt-1 text-sm text-gray-600">
              회원가입 없이 닉네임과 비밀번호로 써요. 비밀번호는 거래 상태를 바꾸거나 글을 지울 때 필요해요.
            </p>
          </div>

          <Fieldset title="어떤 글인가요?">
            <div className="grid grid-cols-3 gap-2">
              {TRADE_KINDS.map((k) => (
                <label
                  key={k.value}
                  className={`cursor-pointer rounded-xl border p-3 text-center ${
                    f.kind === k.value ? "border-primary-500 bg-primary-50" : "border-gray-300 hover:bg-gray-50"
                  }`}
                >
                  <input
                    type="radio"
                    name="kind"
                    className="sr-only"
                    checked={f.kind === k.value}
                    onChange={() => setF((s) => ({ ...s, kind: k.value }))}
                  />
                  <span className="block font-bold text-gray-900">{k.label}</span>
                  <span className="block text-xs text-gray-500">{k.desc}</span>
                </label>
              ))}
            </div>
          </Fieldset>

          <Fieldset title="물건">
            <PhotoUploader folder="trades" value={f.photos} onChange={(photos) => setF((s) => ({ ...s, photos }))} />
            <div className="grid gap-4 sm:grid-cols-[12rem_1fr]">
              <Field label="분류" required>
                <select value={f.category} onChange={set("category")} className={inputCls}>
                  {TRADE_CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.icon} {c.label}
                    </option>
                  ))}
                </select>
              </Field>
              <Field label="제목" required>
                <input
                  required
                  maxLength={60}
                  value={f.title}
                  onChange={set("title")}
                  placeholder={f.kind === "wanted" ? "예) 아기 보행기 구해요" : "예) 유아 카시트 나눔해요 (6개월 사용)"}
                  className={inputCls}
                />
              </Field>
            </div>
            {f.kind === "exchange" && (
              <Field label="바꾸고 싶은 물건">
                <input maxLength={100} value={f.want_item} onChange={set("want_item")} placeholder="예) 아동 자전거, 그림책 세트" className={inputCls} />
              </Field>
            )}
            <Field label="내용" required hint="물건 상태, 사용 기간, 거래 방법(직접 만남 장소 등)을 적어 주세요.">
              <textarea required minLength={5} maxLength={3000} rows={6} value={f.body} onChange={set("body")} className={inputCls} />
            </Field>
          </Fieldset>

          <Fieldset title="거래 희망 지역">
            <div className="grid gap-4 sm:grid-cols-3">
              <Field label="시·도" required>
                <select required value={f.sido} onChange={set("sido")} className={inputCls}>
                  <option value="">선택</option>
                  {SIDO_LIST.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </Field>
              <Field label="시·군·구">
                <input value={f.sigungu} onChange={set("sigungu")} placeholder="예) 광진구" className={inputCls} />
              </Field>
              <Field label="동네">
                <input value={f.dong} onChange={set("dong")} placeholder="예) 자양동" className={inputCls} />
              </Field>
            </div>
          </Fieldset>

          <Fieldset title="작성자">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="닉네임" required>
                <input required minLength={2} maxLength={20} value={f.nickname} onChange={set("nickname")} placeholder="예) 자양동 이웃" className={inputCls} />
              </Field>
              <Field label="비밀번호" required hint="4자 이상. 잊으면 글을 고치거나 지울 수 없어요.">
                <input required type="password" minLength={4} maxLength={30} value={f.password} onChange={set("password")} autoComplete="new-password" className={inputCls} />
              </Field>
            </div>
            <p className="rounded-lg bg-secondary-50 p-3 text-sm text-secondary-800">
              🔒 전화번호·주소·계좌번호 같은 개인정보는 쓰지 마세요. 거래 약속은 <b>댓글</b>로 정하고, 공공장소에서 직접 만나 주고받기를 권해요.
            </p>
          </Fieldset>

          <Fieldset title="자동 입력 방지">
            <CaptchaField ref={captchaRef} note="같은 접속지에서 하루 10건까지 글을 쓸 수 있어요." />
          </Fieldset>

          {error && <p className="rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{error}</p>}

          <div className="flex gap-2">
            <Link href="/trade" className={`${secondaryBtn} py-3`}>
              취소
            </Link>
            <button disabled={sending} className={`${primaryBtn} flex-1 py-3 text-base`}>
              {sending ? "올리는 중…" : "글 올리기"}
            </button>
          </div>
        </form>
      </div>
    </main>
  );
}
