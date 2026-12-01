"use client";

// 메인페이지 하단: 공유누리·서울시 열린데이터광장처럼 인증키를 받아 API로 가져가는 안내
import Link from "next/link";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";

type Overview = { services: number; facilities: number; slot_from: string | null; slot_to: string | null };

const STEPS = ["인증키 발급", "API 호출", "서비스에 표시"];

export default function OpenApiSection() {
  const [o, setO] = useState<Overview | null>(null);
  useEffect(() => {
    supabase.rpc("openapi_overview").then(({ data }) => data && setO(data as Overview));
  }, []);
  const days = o?.slot_from && o.slot_to ? Math.round((Date.parse(o.slot_to) - Date.parse(o.slot_from)) / 86_400_000) + 1 : null;

  return (
    <section className="mt-10 rounded-2xl border border-secondary-200 bg-white p-6 md:p-8" aria-labelledby="openapi-title">
      <div className="grid gap-6 md:grid-cols-[1.3fr_1fr] md:items-center">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full bg-secondary-100 px-2.5 py-0.5 text-xs font-semibold text-secondary-800">Open API</span>
            <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-800">시연용 가데이터 포함</span>
          </div>
          <h2 id="openapi-title" className="mt-3 text-xl font-bold text-gray-900 md:text-2xl">서울시 체육시설 예약 정보를 API로 가져가세요</h2>
          <p className="mt-2 text-sm text-gray-600 md:text-base">
            테니스장·풋살장·축구장 등 서울시 공공서비스예약 체육시설의 위치·요금·운영시간과 날짜별 예약 현황을 인증키 하나로 받을 수 있어요.
            AI 비서나 지역 서비스가 &ldquo;토요일 저녁 비어 있는 풋살장&rdquo;에 바로 답하도록 연결해 보세요.
          </p>
          <ol className="mt-4 flex flex-wrap items-center gap-1 text-xs text-gray-600">
            {STEPS.map((s, i) => (
              <li key={s} className="flex items-center gap-1">
                <span className="rounded-md bg-gray-100 px-2 py-1">{i + 1}. {s}</span>
                {i < STEPS.length - 1 && <span aria-hidden>→</span>}
              </li>
            ))}
          </ol>
          <div className="mt-5 flex flex-wrap gap-2">
            <Link href="/openapi#key" className="rounded-xl bg-secondary-700 px-5 py-2.5 font-semibold text-white hover:bg-secondary-800">인증키 발급받기</Link>
            <Link href="/openapi" className="rounded-xl border border-gray-300 px-5 py-2.5 font-semibold text-gray-800 hover:bg-gray-50">API 명세 보기</Link>
          </div>
        </div>
        <dl className="grid grid-cols-3 gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 md:grid-cols-1">
          <Num label="예약 서비스" value={o?.services} unit="개" />
          <Num label="체육시설" value={o?.facilities} unit="곳" />
          <Num label="날짜별 예약 현황" value={days} unit="일치" />
        </dl>
      </div>
    </section>
  );
}

function Num({ label, value, unit }: { label: string; value: number | null | undefined; unit: string }) {
  return (
    <div className="bg-gray-50 px-4 py-3">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-lg font-bold tabular-nums text-gray-900 md:text-2xl">
        {value == null ? "…" : value.toLocaleString()}
        {value != null && <span className="ml-0.5 text-sm font-medium text-gray-500">{unit}</span>}
      </dd>
    </div>
  );
}
