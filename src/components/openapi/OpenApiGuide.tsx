"use client";

import { useEffect, useRef, useState } from "react";
import CaptchaField, { type CaptchaHandle } from "../CaptchaField";
import { supabase } from "@/lib/supabase";
import { ENDPOINTS, KEY_PARAM, RESULT_CODES, type Endpoint } from "./spec";

type Overview = { services: number; facilities: number; slot_from: string | null; slot_to: string | null; keys: number };
type Issued = { key: string; org: string; dailyLimit: number };

const box = "rounded-2xl border border-gray-200 bg-white p-5 md:p-6";
const input = "w-full rounded-lg border border-gray-400 bg-white px-3 py-2 text-sm outline-none focus:border-primary-500 focus:ring-2 focus:ring-primary-100";

export default function OpenApiGuide() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [issued, setIssued] = useState<Issued | null>(null);

  useEffect(() => {
    supabase.rpc("openapi_overview").then(({ data }) => data && setOverview(data as Overview));
  }, []);

  return (
    <main className="flex-1 bg-gray-50 px-4 py-8 md:px-6">
      <div className="mx-auto grid max-w-5xl gap-8">
        <header className="grid gap-3">
          <p className="text-sm font-semibold text-primary-700">서로서로 Open API · 내부 테스트용</p>
          <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">서울시 체육시설 예약 정보 API</h1>
          <p className="max-w-3xl text-gray-600">
            서울시 공공서비스예약의 체육시설 예약 서비스와 날짜·시간별 예약 현황을 인증키 하나로 받아 갈 수 있어요.
            AI 비서, 지역 포털, 생활체육 앱이 &ldquo;이번 주 토요일 저녁 비어 있는 풋살장&rdquo; 같은 질문에 바로 답하도록 돕습니다.
          </p>
          <dl className="mt-2 grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-gray-200 bg-gray-200 md:grid-cols-4">
            <Stat label="예약 서비스" value={overview ? overview.services.toLocaleString() : "…"} unit="개" />
            <Stat label="시설" value={overview ? overview.facilities.toLocaleString() : "…"} unit="곳" />
            <Stat label="예약 현황 기간" value={overview?.slot_from && overview.slot_to ? `${md(overview.slot_from)}~${md(overview.slot_to)}` : "…"} />
            <Stat label="발급된 인증키" value={overview ? overview.keys.toLocaleString() : "…"} unit="개" />
          </dl>
          <p className="rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900">
            시설·서비스 정보는 서울시 자료를 매일 0시에 받아 온 실제 정보입니다. <b>시간대별 빈자리(slots)는 내부 테스트용 가상 데이터</b>이며,
            응답마다 <code className="font-mono">&quot;data_kind&quot;: &quot;sample&quot;</code>로 표시합니다. 실제 예약은 각 서비스의 booking_url에서 진행됩니다.
          </p>
        </header>

        <KeyForm issued={issued} onIssued={setIssued} />

        <section className="grid gap-4" aria-labelledby="spec-title">
          <div>
            <h2 id="spec-title" className="text-xl font-bold text-gray-900">API 목록</h2>
            <p className="mt-1 text-sm text-gray-600">
              모든 요청은 GET이고 JSON으로 답합니다. 인증키는 <code className="font-mono">?key=</code> 또는 <code className="font-mono">X-API-Key</code> 헤더로 보내고,
              다른 도메인의 웹페이지에서 바로 불러도 됩니다(CORS 허용). 인증키 하나당 하루 1,000회까지 부를 수 있어요.
            </p>
          </div>
          {ENDPOINTS.map((ep) => (
            <EndpointCard key={ep.id} ep={ep} />
          ))}
          <div className={box}>
            <h3 className="font-bold text-gray-900">결과 코드</h3>
            <div className="mt-3 overflow-x-auto">
              <table className="w-full min-w-[28rem] text-left text-sm">
                <thead className="text-gray-500">
                  <tr><th className="py-1.5 pr-4 font-medium">code</th><th className="py-1.5 pr-4 font-medium">HTTP</th><th className="py-1.5 font-medium">뜻</th></tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {RESULT_CODES.map(([c, h, d]) => (
                    <tr key={c}><td className="py-1.5 pr-4 font-mono">{c}</td><td className="py-1.5 pr-4 tabular-nums">{h}</td><td className="py-1.5 text-gray-700">{d}</td></tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </section>

        {/* 인증키를 새로 받으면 바로 해보기 칸을 그 키로 다시 그린다 */}
        <TryIt key={issued?.key ?? "none"} initialKey={issued?.key ?? ""} />
      </div>
    </main>
  );
}

const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

function Stat({ label, value, unit }: { label: string; value: string; unit?: string }) {
  return (
    <div className="bg-white px-4 py-3">
      <dt className="text-xs text-gray-500">{label}</dt>
      <dd className="text-xl font-bold tabular-nums text-gray-900">
        {value}
        {unit && value !== "…" && <span className="ml-0.5 text-sm font-medium text-gray-500">{unit}</span>}
      </dd>
    </div>
  );
}

// ---------- 인증키 발급 ----------
function KeyForm({ issued, onIssued }: { issued: Issued | null; onIssued: (v: Issued) => void }) {
  const [org, setOrg] = useState("");
  const [purpose, setPurpose] = useState("");
  const [agree, setAgree] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const captchaRef = useRef<CaptchaHandle>(null);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    setError(null);
    try {
      const res = await fetch("/api/openapi/keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ org, purpose, agree, captchaToken: captchaRef.current?.token(), captchaAnswer: captchaRef.current?.answer() }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "발급하지 못했어요.");
        captchaRef.current?.refresh();
        return;
      }
      onIssued({ key: data.key, org: data.org, dailyLimit: data.dailyLimit });
    } catch {
      setError("네트워크 오류로 발급하지 못했어요. 다시 시도해 주세요.");
    } finally {
      setSending(false);
    }
  };

  const copy = async () => {
    if (!issued) return;
    try {
      await navigator.clipboard.writeText(issued.key);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <section id="key" className={box} aria-labelledby="key-title">
      <h2 id="key-title" className="text-xl font-bold text-gray-900">인증키 발급</h2>
      {issued ? (
        <div className="mt-4 grid gap-3">
          <p className="text-gray-700"><b>{issued.org}</b>의 인증키가 발급되었어요. 하루 {issued.dailyLimit.toLocaleString()}회까지 부를 수 있어요.</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-xl bg-primary-50 px-4 py-3 font-mono text-base font-semibold text-primary-900 md:text-lg">{issued.key}</code>
            <button type="button" onClick={copy} className="rounded-lg border border-gray-400 bg-white px-4 py-2 text-sm font-semibold hover:bg-gray-50">
              {copied ? "복사됨" : "복사"}
            </button>
          </div>
          <p className="text-sm font-semibold text-danger-700">이 화면을 벗어나면 인증키를 다시 볼 수 없어요. 지금 안전한 곳에 저장해 두세요.</p>
          <p className="text-sm text-gray-600">아래 &lsquo;바로 해보기&rsquo;에 이 인증키가 들어가 있어요. [호출]을 눌러 확인해 보세요.</p>
        </div>
      ) : (
        <form onSubmit={submit} className="mt-4 grid gap-4">
          <p className="text-sm text-gray-600">기관·서비스 이름과 활용 목적만 받아요. 개인정보(이름·연락처)는 받지 않고, 발급은 바로 됩니다.</p>
          <div className="grid gap-4 md:grid-cols-2">
            <label className="grid gap-1 text-sm">
              <span className="font-semibold text-gray-800">기관·서비스 이름 <span className="text-danger-600">*</span></span>
              <input id="openapi-org" required minLength={2} maxLength={60} value={org} onChange={(e) => setOrg(e.target.value)} placeholder="예) AI 국민비서 연계 시험" className={input} />
            </label>
            <label className="grid gap-1 text-sm">
              <span className="font-semibold text-gray-800">활용 목적 <span className="text-danger-600">*</span></span>
              <input id="openapi-purpose" required minLength={5} maxLength={300} value={purpose} onChange={(e) => setPurpose(e.target.value)} placeholder="예) 체육시설 빈 시간 안내 챗봇" className={input} />
            </label>
          </div>
          <div className="rounded-xl bg-gray-50 p-4 text-sm text-gray-700">
            <p className="font-semibold text-gray-900">이용 약관 (요약)</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              <li>시설·서비스 정보의 출처는 서울시 공공서비스예약이며, 활용 시 출처를 표시합니다.</li>
              <li>시간대별 예약 현황은 내부 테스트용 가상 데이터로, 실제 예약 가능 여부를 보장하지 않습니다.</li>
              <li>인증키 하나당 하루 1,000회까지 부를 수 있고, 과도한 호출이나 부정 사용이 있으면 사용을 중지할 수 있습니다.</li>
              <li>인증키를 다른 사람과 공유하지 않습니다.</li>
            </ul>
            <label className="mt-3 flex items-center gap-2 font-semibold">
              <input id="openapi-agree" type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="h-4 w-4" />
              위 내용에 동의합니다
            </label>
          </div>
          <CaptchaField ref={captchaRef} note="자동 발급을 막기 위한 문자예요. 같은 곳에서 하루 3개까지 발급할 수 있어요." />
          {error && <p className="text-sm font-semibold text-danger-700" role="alert">{error}</p>}
          <div>
            <button disabled={sending || !agree} className="rounded-xl bg-primary-600 px-5 py-2.5 font-semibold text-white hover:bg-primary-700 disabled:opacity-50">
              {sending ? "발급 중…" : "인증키 발급받기"}
            </button>
          </div>
        </form>
      )}
    </section>
  );
}

// ---------- 명세 카드 ----------
function EndpointCard({ ep }: { ep: Endpoint }) {
  const params = [KEY_PARAM, ...ep.params];
  return (
    <article className={box}>
      <div className="flex flex-wrap items-center gap-2">
        <span className="rounded-md bg-primary-100 px-2 py-0.5 font-mono text-xs font-bold text-primary-800">{ep.method}</span>
        <code className="break-all font-mono text-sm font-semibold text-gray-900">{ep.path}</code>
      </div>
      <h3 className="mt-2 text-lg font-bold text-gray-900">{ep.title}</h3>
      <p className="mt-1 text-sm text-gray-600">{ep.desc}</p>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[32rem] text-left text-sm">
          <thead className="text-gray-500">
            <tr><th className="py-1.5 pr-4 font-medium">요청 값</th><th className="py-1.5 pr-4 font-medium">필수</th><th className="py-1.5 pr-4 font-medium">설명</th><th className="py-1.5 font-medium">예</th></tr>
          </thead>
          <tbody className="divide-y divide-gray-100">
            {params.map((p) => (
              <tr key={p.name}>
                <td className="py-1.5 pr-4 font-mono">{p.name}</td>
                <td className="py-1.5 pr-4">{p.required ? "필수" : ""}</td>
                <td className="py-1.5 pr-4 text-gray-700">{p.desc}</td>
                <td className="py-1.5 font-mono text-gray-600">{p.example ?? ""}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <details className="mt-3">
        <summary className="cursor-pointer text-sm font-semibold text-primary-700">응답 예시 보기</summary>
        <pre className="mt-2 overflow-x-auto rounded-lg bg-gray-900 p-4 font-mono text-xs leading-relaxed text-gray-100">{ep.response}</pre>
      </details>
    </article>
  );
}

// ---------- 바로 해보기 ----------
function TryIt({ initialKey }: { initialKey: string }) {
  const [key, setKey] = useState(initialKey);
  const [epId, setEpId] = useState(ENDPOINTS[0].id);
  const ep = ENDPOINTS.find((e) => e.id === epId)!;
  const [query, setQuery] = useState(ep.sample);
  const [id, setId] = useState("");
  const [result, setResult] = useState<{ status: number; ms: number; body: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const needsId = ep.path.includes("{id}");
  const path = ep.path.replace("{id}", id.trim() || "{id}");
  const url = `${path}?key=${key.trim() || "{인증키}"}${query.trim() ? `&${query.trim().replace(/^[?&]/, "")}` : ""}`;

  const call = async () => {
    setLoading(true);
    const t = performance.now();
    try {
      const res = await fetch(url, { cache: "no-store" });
      const text = await res.text();
      let body = text;
      let json: { items?: { id?: string; schedule?: unknown; bookable?: boolean }[] } | null = null;
      try {
        json = JSON.parse(text);
        body = JSON.stringify(json, null, 2);
      } catch {}
      setResult({ status: res.status, ms: Math.round(performance.now() - t), body });
      // 목록을 부르면 접수 중이고 운영 규칙(예약 시간칸)이 있는 첫 서비스 id를 상세·현황 칸에 넣어 둔다
      if (ep.id === "sports" && json?.items?.length) {
        const pick = json.items.find((i) => i.schedule && i.bookable) ?? json.items.find((i) => i.schedule) ?? json.items[0];
        if (pick.id) setId(pick.id);
      }
    } catch {
      setResult({ status: 0, ms: 0, body: "네트워크 오류로 부르지 못했어요." });
    } finally {
      setLoading(false);
    }
  };

  return (
    <section id="try" className={box} aria-labelledby="try-title">
      <h2 id="try-title" className="text-xl font-bold text-gray-900">바로 해보기</h2>
      <p className="mt-1 text-sm text-gray-600">인증키를 넣고 API를 골라 [호출]을 누르면 실제 응답이 나와요. 목록을 먼저 부르면 예약 시간이 있는 서비스 id가 자동으로 채워져요.</p>
      <div className="mt-4 grid gap-3 md:grid-cols-[1fr_1fr]">
        <label className="grid gap-1 text-sm">
          <span className="font-semibold text-gray-800">인증키</span>
          <input id="try-key" value={key} onChange={(e) => setKey(e.target.value)} placeholder="발급받은 40자 인증키" className={`${input} font-mono`} />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="font-semibold text-gray-800">API</span>
          <select
            id="try-endpoint"
            value={epId}
            onChange={(e) => {
              setEpId(e.target.value);
              setQuery(ENDPOINTS.find((x) => x.id === e.target.value)!.sample);
              setResult(null);
            }}
            className={input}
          >
            {ENDPOINTS.map((e) => (
              <option key={e.id} value={e.id}>{e.title}</option>
            ))}
          </select>
        </label>
        {needsId && (
          <label className="grid gap-1 text-sm md:col-span-2">
            <span className="font-semibold text-gray-800">서비스 id</span>
            <input id="try-id" value={id} onChange={(e) => setId(e.target.value)} placeholder="목록 응답의 id" className={`${input} font-mono`} />
          </label>
        )}
        <label className="grid gap-1 text-sm md:col-span-2">
          <span className="font-semibold text-gray-800">요청 값 (key 외)</span>
          <input id="try-query" value={query} onChange={(e) => setQuery(e.target.value)} placeholder="예) sigungu=마포구&type=풋살장" className={`${input} font-mono`} />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <code className="min-w-0 flex-1 break-all rounded-lg bg-gray-100 px-3 py-2 font-mono text-xs text-gray-800">GET {url}</code>
        <button
          type="button"
          onClick={call}
          disabled={loading || !key.trim() || (needsId && !id.trim())}
          className="rounded-xl bg-primary-600 px-5 py-2 font-semibold text-white hover:bg-primary-700 disabled:opacity-50"
        >
          {loading ? "부르는 중…" : "호출"}
        </button>
      </div>
      {result && (
        <div className="mt-4">
          <p className="text-sm text-gray-600">
            HTTP <b className={result.status >= 200 && result.status < 300 ? "text-success-700" : "text-danger-700"}>{result.status || "-"}</b>
            {result.ms > 0 && <> · {result.ms}ms</>}
          </p>
          <pre className="mt-2 max-h-[28rem] overflow-auto rounded-lg bg-gray-900 p-4 font-mono text-xs leading-relaxed text-gray-100">{result.body}</pre>
        </div>
      )}
    </section>
  );
}
