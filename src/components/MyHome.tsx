"use client";

// 내 신청·이용 (대표 페이지): 모음터에 신청한 것과 나눔터에서 빌린 것을 번호 하나로 조회한다.
// 로그인 없이 받은 번호로만 조회한다 (번호를 아는 사람만, 개인정보는 보이지 않음).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { inputCls, PageHeader } from "./ui";

type Kind = "apply" | "rental";

const CARDS: { kind: Kind; icon: string; title: string; desc: string; label: string; placeholder: string; formats: string[]; to: (no: string) => string }[] = [
  {
    kind: "apply",
    icon: "📝",
    title: "등록 신청 조회",
    desc: "모음터에 신청한 물품·공간·강좌가 지금 어느 단계인지, 나눔터에 공개된 뒤 이웃이 몇 번 이용했는지 봐요.",
    label: "접수번호",
    placeholder: "예) GK3I4B4",
    formats: ["물품: G로 시작하는 7자리", "육아용품 기부: D로 시작하는 7자리", "공간·강좌(기관): 8자리"],
    to: (no) => `/gather/status?no=${encodeURIComponent(no)}`,
  },
  {
    kind: "rental",
    icon: "🔎",
    title: "대여 신청 조회",
    desc: "나눔터에서 신청한 대여의 수령 거점·수령일·반납 예정일과 연장 여부를 봐요.",
    label: "대여번호",
    placeholder: "예) R8H2T61",
    formats: ["대여번호: R로 시작하는 7자리"],
    to: (no) => `/share/rent?no=${encodeURIComponent(no)}`,
  },
];

// 내부 테스트용 가상 데이터의 번호 (눌러서 바로 조회)
const DEMO: { no: string; kind: Kind; label: string }[] = [
  { no: "GK3I4B4", kind: "apply", label: "아이스박스 · 나눔 종료, 이웃 5회 이용" },
  { no: "GB4K7Z1", kind: "apply", label: "유아 자전거 · 담당자 승인 대기" },
  { no: "D3A7K21", kind: "apply", label: "유모차 기부 · 3가정에서 사용" },
  { no: "S7J2A101", kind: "apply", label: "교회 주차장 · 나눔터 공개" },
  { no: "R8H2T61", kind: "rental", label: "유모차 대여 · 대여중" },
];

export default function MyHome() {
  return (
    <main className="flex-1 bg-gray-50">
      <PageHeader title="내 신청·이용" desc="신청하거나 빌릴 때 받은 번호로 진행 상황을 확인해요. 로그인은 필요 없어요." />

      <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 md:px-6">
        <div className="grid gap-4 lg:grid-cols-2">
          {CARDS.map((c) => (
            <LookupCard key={c.kind} card={c} />
          ))}
        </div>

        <section aria-labelledby="demo-h" className="rounded-2xl border border-dashed border-gray-300 bg-white p-5">
          <h2 id="demo-h" className="font-bold text-gray-900">
            🧪 테스트용 예시 번호로 둘러보기
          </h2>
          <p className="mt-1 text-sm text-gray-600">가상 데이터예요. 누르면 바로 조회 화면으로 가요.</p>
          <ul className="mt-3 flex flex-wrap gap-2">
            {DEMO.map((d) => (
              <li key={d.no}>
                <Link
                  href={CARDS.find((c) => c.kind === d.kind)!.to(d.no)}
                  className="inline-flex items-center gap-2 rounded-full border border-gray-300 px-3 py-1.5 text-sm text-gray-700 hover:border-primary-500 hover:bg-primary-50"
                >
                  <span className="font-mono font-semibold text-gray-900">{d.no}</span>
                  <span className="text-gray-500">{d.label}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="help-h" className="grid gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-700">
            <h2 id="help-h" className="font-bold text-gray-900">
              번호를 잊었나요?
            </h2>
            <p className="mt-2">신청을 마친 화면과 안내 문자에 번호가 있어요. 찾을 수 없으면 물품을 맡긴(빌린) 거점에 이름과 연락처로 문의해 주세요.</p>
            <Link href="/gather#depots" className="mt-2 inline-block font-semibold text-primary-700 hover:underline">
              거점 연락처 보기 →
            </Link>
          </div>
          <div className="rounded-2xl border border-gray-200 bg-white p-5 text-sm text-gray-700">
            <h2 className="font-bold text-gray-900">새로 신청하려면</h2>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/gather" className="rounded-lg border border-gray-300 px-3 py-2 font-semibold hover:bg-gray-50">
                🙋 모음터에서 나누기·등록
              </Link>
              <Link href="/share" className="rounded-lg border border-gray-300 px-3 py-2 font-semibold hover:bg-gray-50">
                🔍 나눔터에서 찾기·빌리기
              </Link>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function LookupCard({ card: c }: { card: (typeof CARDS)[number] }) {
  const router = useRouter();
  const [no, setNo] = useState("");
  return (
    <section aria-labelledby={`lk-${c.kind}`} className="flex flex-col rounded-2xl border border-gray-200 bg-white p-5">
      <h2 id={`lk-${c.kind}`} className="text-xl font-bold text-gray-900">
        <span aria-hidden>{c.icon}</span> {c.title}
      </h2>
      <p className="mt-1 flex-1 text-sm text-gray-600">{c.desc}</p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (no.trim()) router.push(c.to(no.trim()));
        }}
        className="mt-4 flex gap-2"
      >
        <input
          value={no}
          onChange={(e) => setNo(e.target.value.toUpperCase())}
          placeholder={c.placeholder}
          maxLength={12}
          aria-label={c.label}
          className={`${inputCls} min-w-0 flex-1 py-3 font-mono text-base uppercase`}
        />
        <button className="shrink-0 rounded-lg bg-primary-500 px-5 font-semibold text-white hover:bg-primary-600">조회</button>
      </form>
      <ul className="mt-2 space-y-0.5 text-xs text-gray-500">
        {c.formats.map((f) => (
          <li key={f}>· {f}</li>
        ))}
      </ul>
    </section>
  );
}
