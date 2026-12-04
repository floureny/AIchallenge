"use client";

// 현장 작업자 화면 (기획안 Ⅹ-3): 큰 글씨·큰 버튼·번호(QR) 입력 중심. 개인정보는 보이지 않는다.
// 모음터 분류(육아용품·의류·도서·공구·캠핑·기타)별로 할 일을 나눠 본다.
// 기부(대여 품목, 모든 분류): 반입 확인 → 검수·세척·소독(체크리스트, 육아용품은 리콜 조회) → 담당자 승인 요청 / 대여 물품 전달 / 반납 확인 / 소독 완료
// 개인 물품: 반입 확인 → 검수(구성품·작동·오염·세척) → 담당자 승인 요청
import { useCallback, useEffect, useRef, useState } from "react";
import { fmtDay } from "@/lib/baby";
import { PERSONAL_CATEGORIES } from "@/lib/personal-items";
import { photoUrl } from "@/lib/photos";

type Lookup =
  | {
      kind: "donation";
      receipt_no: string;
      item: string;
      item_type: string;
      icon: string;
      category?: string;
      needs_check: boolean;
      accept_note: string;
      model: string | null;
      made_year: number | null;
      condition: string;
      description: string | null;
      photos: string[];
      delivery: "dropoff" | "pickup";
      depot: string;
      pickup_time: string | null;
      status: string;
      expires_at: string;
      last_inspection: { result: string; worker: string } | null;
      is_demo?: boolean;
    }
  | {
      kind: "goods";
      receipt_no: string;
      category: string;
      item: string;
      model: string | null;
      made_year: number | null;
      condition: string;
      description: string | null;
      photos: string[];
      delivery: "dropoff" | "pickup";
      depot: string;
      pickup_time: string | null;
      status: string;
      expires_at: string;
      inspection: { worker: string; result: "pass" | "fail"; note: string | null } | null;
      is_demo?: boolean;
    }
  | {
      kind: "asset";
      asset_no: string;
      item: string;
      icon: string;
      model: string | null;
      made_year: number | null;
      depot: string;
      status: string;
      rental_count: number;
      rental: { rental_no: string; status: string; start_date: string; due_date: string } | null;
    };

// 할 일 한 줄. grp는 모음터 분류(baby·clothes·books·tools·camping·other), 개인 물품은 icon이 없어 분류 아이콘을 쓴다
type Task = { code: string; grp: string; item: string; icon: string | null; depot: string; is_demo?: boolean };
type Today = {
  mine_today: number;
  to_receive: (Task & { delivery: string })[];
  to_inspect: (Task & { needs_check: boolean })[];
  to_sanitize: Task[];
  to_handover: (Task & { asset_no: string; start_date: string })[];
  awaiting: Record<string, number>; // 분류별 담당자 승인 대기
  awaiting_approval: number;
};

const categoryOf = (grp: string) => PERSONAL_CATEGORIES.find((c) => c.code === grp);
const taskIcon = (t: Task) => t.icon ?? categoryOf(t.grp)?.icon ?? "📦";
const demoTag = (t: { is_demo?: boolean }) => (t.is_demo ? " · 🧪테스트" : "");

// 개인 물품 검수 항목 (관리자 상세 화면과 같은 키)
const GOODS_CHECKS = [
  ["parts", "구성품이 모두 있어요"],
  ["working", "작동·사용에 문제가 없어요"],
  ["clean", "오염·냄새·파손이 없어요"],
  ["washed", "세척·정리를 마쳤어요"],
] as const;

const CHECKS = [
  ["parts", "부품이 모두 있어요"],
  ["frame", "프레임·잠금·접이 장치가 정상이에요"],
  ["wheels", "바퀴·브레이크·벨트가 정상이에요"],
  ["fabric", "천·쿠션에 오염·찢어짐이 없어요"],
  ["washed", "세척·소독을 마쳤어요"],
] as const;

async function call<T>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const res = await fetch("/api/worker/rpc", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fn, args }) });
  if (res.status === 401) {
    window.location.replace("/worker/login");
    throw new Error("로그인이 필요해요.");
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error ?? "처리하지 못했어요.");
  return body.data as T;
}

const bigBtn = "w-full rounded-2xl px-5 py-5 text-xl font-bold disabled:opacity-40";

export default function WorkerApp() {
  const [worker, setWorker] = useState<string | null>(null);
  const [today, setToday] = useState<Today | null>(null);
  const [code, setCode] = useState("");
  const [item, setItem] = useState<Lookup | null | undefined>(undefined);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [scan, setScan] = useState(false);
  const [grp, setGrp] = useState(""); // 분류 칩 ("" = 전체)

  const refreshToday = useCallback(() => call<Today>("worker_today").then(setToday).catch(() => {}), []);

  useEffect(() => {
    fetch("/api/worker/rpc")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s) => {
        setWorker(s.worker);
        refreshToday();
      })
      .catch(() => window.location.replace("/worker/login"));
  }, [refreshToday]);

  const open = async (c: string) => {
    const v = c.trim().toUpperCase();
    if (!v) return;
    setCode(v);
    setMsg(null);
    setItem(undefined);
    try {
      setItem(await call<Lookup | null>("worker_lookup", { p_code: v }));
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    }
  };

  const act = async (fn: string, args: Record<string, unknown>, ok: string) => {
    setBusy(true);
    setMsg(null);
    try {
      await call(fn, args);
      setMsg({ ok: true, text: ok });
      await open(code);
      refreshToday();
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally {
      setBusy(false);
    }
  };

  if (!worker) return <main className="flex-1 bg-gray-50 py-20 text-center text-gray-400">확인 중…</main>;

  return (
    <main className="flex-1 bg-gray-100 px-4 py-5">
      <div className="mx-auto max-w-xl space-y-4 text-lg">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm text-gray-500">모음터 · 현장 작업</p>
            <h1 className="text-2xl font-bold text-gray-900">{worker} 님</h1>
          </div>
          <div className="text-right">
            <p className="text-sm text-gray-500">오늘 처리</p>
            <p className="text-3xl font-bold text-primary-700 tabular-nums">{today?.mine_today ?? "…"}건</p>
          </div>
        </div>

        {/* 번호 입력 */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            open(code);
          }}
          className="rounded-2xl bg-white p-4 shadow-sm"
        >
          <label htmlFor="code" className="block text-base font-semibold text-gray-800">
            접수번호 · 물품번호 · 대여번호
          </label>
          <div className="mt-2 flex gap-2">
            <input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="예) D5B2M88"
              autoComplete="off"
              className="min-w-0 flex-1 rounded-xl border-2 border-gray-400 px-4 py-4 font-mono text-2xl uppercase tracking-wider outline-none focus:border-primary-500"
            />
            <button className="shrink-0 rounded-xl bg-gray-900 px-5 text-xl font-bold text-white">확인</button>
          </div>
          <button type="button" onClick={() => setScan(true)} className="mt-2 w-full rounded-xl border-2 border-dashed border-gray-400 py-3 text-lg font-semibold text-gray-700">
            📷 QR 라벨 스캔
          </button>
        </form>
        {scan && (
          <QrScanner
            onClose={() => setScan(false)}
            onCode={(c) => {
              setScan(false);
              open(c);
            }}
          />
        )}

        {msg && <p className={`rounded-2xl p-4 text-lg font-semibold ${msg.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{msg.ok ? "✓ " : "⚠ "}{msg.text}</p>}

        {item === null && <p className="rounded-2xl bg-white p-5 text-center text-gray-600">번호를 찾을 수 없어요. 다시 확인해 주세요.</p>}
        {item && item.kind === "donation" && <DonationTask d={item} busy={busy} act={act} />}
        {item && item.kind === "goods" && <GoodsTask g={item} busy={busy} act={act} />}
        {item && item.kind === "asset" && <AssetTask a={item} busy={busy} act={act} />}

        {/* 오늘 할 일: 모음터 분류별 */}
        {today && <TodayBoard today={today} grp={grp} setGrp={setGrp} onPick={open} />}

        <button
          onClick={async () => {
            await fetch("/api/worker/logout", { method: "POST" });
            window.location.replace("/worker/login");
          }}
          className="w-full py-3 text-base text-gray-500 underline"
        >
          작업 끝내기 (로그아웃)
        </button>
      </div>
    </main>
  );
}

function TodayBoard({ today, grp, setGrp, onPick }: { today: Today; grp: string; setGrp: (g: string) => void; onPick: (c: string) => void }) {
  const pick = <T extends Task>(list: T[]) => (grp ? list.filter((t) => t.grp === grp) : list);
  const count = (g: string) =>
    [today.to_receive, today.to_inspect, today.to_sanitize, today.to_handover].reduce((n, l: Task[]) => n + l.filter((t) => !g || t.grp === g).length, 0);
  const awaiting = grp ? (today.awaiting[grp] ?? 0) : today.awaiting_approval;
  const receive = pick(today.to_receive);
  const inspect = pick(today.to_inspect);
  const sanitize = pick(today.to_sanitize);
  const handover = pick(today.to_handover);
  const empty = !receive.length && !inspect.length && !sanitize.length && !handover.length;

  return (
    <section className="space-y-3">
      <div role="radiogroup" aria-label="분류" className="flex flex-wrap gap-2">
        {[{ code: "", label: "전체", icon: "🗂️" }, ...PERSONAL_CATEGORIES].map((c) => {
          const n = count(c.code);
          const on = grp === c.code;
          return (
            <button
              key={c.code}
              role="radio"
              aria-checked={on}
              onClick={() => setGrp(c.code)}
              className={`inline-flex items-center gap-1.5 rounded-full border-2 px-4 py-2 text-base ${on ? "border-primary-500 bg-primary-50 font-bold text-primary-800" : "border-gray-300 bg-white text-gray-700"}`}
            >
              <span aria-hidden>{c.icon}</span>
              {c.label}
              {n > 0 && <span className="rounded-full bg-amber-100 px-2 text-sm font-bold text-amber-800">{n}</span>}
            </button>
          );
        })}
      </div>
      <TaskList
        title="📦 반입 대기"
        items={receive.map((x) => ({ code: x.code, label: `${taskIcon(x)} ${x.item}`, sub: `${x.depot} · ${x.delivery === "pickup" ? "방문 수거" : "직접 반입"}${demoTag(x)}` }))}
        onPick={onPick}
      />
      <TaskList
        title="🔍 검수 대기"
        items={inspect.map((x) => ({ code: x.code, label: `${taskIcon(x)} ${x.item}${x.needs_check ? " (담당자 확인 필수)" : ""}`, sub: `${x.depot}${demoTag(x)}` }))}
        onPick={onPick}
      />
      <TaskList title="🧼 소독 중 (대여 물품)" items={sanitize.map((x) => ({ code: x.code, label: `${taskIcon(x)} ${x.item}`, sub: `${x.depot}${demoTag(x)}` }))} onPick={onPick} />
      <TaskList
        title="🤝 수령 대기 (대여)"
        items={handover.map((x) => ({ code: x.code, label: `${taskIcon(x)} ${x.item} · ${x.asset_no}`, sub: `${x.depot} · ${fmtDay(x.start_date)} 수령${demoTag(x)}` }))}
        onPick={onPick}
      />
      {empty && <p className="rounded-2xl bg-white p-5 text-center text-gray-600">{grp ? `${categoryOf(grp)?.label} 분류에 ` : ""}지금 할 일이 없어요.</p>}
      <p className="text-center text-sm text-gray-500">담당자 승인 대기 {awaiting}건</p>
    </section>
  );
}

function TaskList({ title, items, onPick }: { title: string; items: { code: string; label: string; sub: string }[]; onPick: (c: string) => void }) {
  if (!items.length) return null;
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm">
      <h2 className="text-lg font-bold text-gray-900">
        {title} <span className="text-primary-700">{items.length}</span>
      </h2>
      <ul className="mt-2 space-y-2">
        {items.map((x) => (
          <li key={x.code}>
            <button onClick={() => onPick(x.code)} className="flex w-full items-center justify-between rounded-xl border-2 border-gray-200 px-4 py-3 text-left hover:border-primary-400">
              <span>
                <span className="block font-semibold text-gray-900">{x.label}</span>
                <span className="block text-sm text-gray-500">{x.sub}</span>
              </span>
              <span className="font-mono text-base text-gray-600">{x.code}</span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

type Act = (fn: string, args: Record<string, unknown>, ok: string) => Promise<void>;

function Header({ icon, title, sub, status }: { icon: string; title: string; sub: string; status: string }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <div>
        <p className="text-sm text-gray-500">{sub}</p>
        <h2 className="text-2xl font-bold text-gray-900">
          <span aria-hidden>{icon}</span> {title}
        </h2>
      </div>
      <span className="shrink-0 rounded-lg bg-gray-900 px-3 py-1.5 text-base font-bold text-white">{status}</span>
    </div>
  );
}

const DONATION_LABEL: Record<string, string> = {
  submitted: "반입 대기",
  received: "검수 대기",
  inspecting: "검수중",
  awaiting_approval: "승인 대기",
  passed: "등록 완료",
  rejected: "불합격",
  expired: "기한 만료",
};

function DonationTask({ d, busy, act }: { d: Extract<Lookup, { kind: "donation" }>; busy: boolean; act: Act }) {
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [recall, setRecall] = useState<{ title: string; action: string }[] | null>(null);
  const [failKind, setFailKind] = useState<"safety" | "other" | "">("");
  const [note, setNote] = useState("");

  useEffect(() => {
    if (d.status !== "received" && d.status !== "inspecting") return;
    call<{ title: string; action: string }[]>("worker_recall_lookup", { p_item_type: d.item_type, p_model: d.model ?? "" })
      .then(setRecall)
      .catch(() => setRecall([]));
  }, [d.receipt_no, d.status, d.item_type, d.model]);

  const isBaby = (d.category ?? "baby") === "baby";
  const checkList = isBaby ? CHECKS : GOODS_CHECKS;
  const allOk = checkList.every(([k]) => checks[k]) && recall !== null && recall.length === 0;

  return (
    <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
      <Header icon={d.icon} title={d.item} sub={`접수번호 ${d.receipt_no} · ${d.depot}`} status={DONATION_LABEL[d.status] ?? d.status} />
      <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5 text-base">
        <dt className="text-gray-500">모델</dt>
        <dd className="font-semibold">{d.model ?? "-"}</dd>
        <dt className="text-gray-500">제조연도</dt>
        <dd className="font-semibold">{d.made_year ?? "모름"}</dd>
        <dt className="text-gray-500">신청 상태</dt>
        <dd className="font-semibold">{d.condition}</dd>
        <dt className="text-gray-500">설명</dt>
        <dd>{d.description ?? "-"}</dd>
      </dl>
      {d.photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {d.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={photoUrl(p)} alt="기부 물품 사진" className="h-24 w-24 shrink-0 rounded-xl object-cover" />
          ))}
        </div>
      )}
      <p className="rounded-xl bg-gray-100 p-3 text-base text-gray-700">✓ 접수 기준: {d.accept_note}</p>

      {d.status === "submitted" && (
        <button disabled={busy} onClick={() => act("worker_receive", { p_receipt_no: d.receipt_no }, "반입 확인했어요. 물품에 QR 라벨을 붙여 주세요.")} className={`${bigBtn} bg-primary-500 text-white`}>
          📦 반입 확인
        </button>
      )}

      {(d.status === "received" || d.status === "inspecting") && (
        <>
          {d.needs_check && <p className="rounded-xl bg-amber-100 p-3 text-base font-semibold text-amber-900">⚠ 안전 책임이 큰 품목이에요. 담당자 최종 확인이 꼭 필요해요.</p>}
          <div className="rounded-xl border-2 border-gray-200 p-3">
            <p className="font-bold text-gray-900">🔎 리콜 조회 <span className="text-sm font-normal text-amber-700">(모의 데이터)</span></p>
            {recall === null ? (
              <p className="mt-1 text-gray-500">조회 중…</p>
            ) : recall.length === 0 ? (
              <p className="mt-1 font-semibold text-success-700">✓ 리콜 대상이 아니에요</p>
            ) : (
              recall.map((r) => (
                <p key={r.title} className="mt-1 font-semibold text-danger-700">
                  ✕ {r.title} — {r.action}
                </p>
              ))
            )}
          </div>
          <div className="space-y-2">
            {checkList.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setChecks((c) => ({ ...c, [k]: !c[k] }))}
                aria-pressed={!!checks[k]}
                className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-4 text-left text-lg font-semibold ${checks[k] ? "border-success-600 bg-success-50 text-success-700" : "border-gray-300 text-gray-800"}`}
              >
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xl ${checks[k] ? "bg-success-600 text-white" : "bg-gray-200"}`}>{checks[k] ? "✓" : ""}</span>
                {label}
              </button>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="메모 (예: 식판에 흠집 조금)" className="w-full rounded-xl border-2 border-gray-300 p-3 text-base" />
          <button
            disabled={busy || !allOk}
            onClick={() => act("worker_inspect", { p_receipt_no: d.receipt_no, p: { checklist: checks, recall, result: "pass", sanitized: !!checks.washed, note } }, "합격으로 보냈어요. 담당자 승인을 기다려요.")}
            className={`${bigBtn} bg-success-600 text-white`}
          >
            ✓ 합격 · 담당자 승인 요청
          </button>
          <div className="rounded-xl border-2 border-danger-200 p-3">
            <p className="font-bold text-danger-700">불합격으로 보내기</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {([
                ["safety", "안전 문제"],
                ["other", "그 외 (부품 부족 등)"],
              ] as const).map(([v, l]) => (
                <button key={v} type="button" onClick={() => setFailKind(v)} className={`rounded-xl border-2 py-3 text-base font-semibold ${failKind === v ? "border-danger-600 bg-danger-50 text-danger-700" : "border-gray-300"}`}>
                  {l}
                </button>
              ))}
            </div>
            <button
              disabled={busy || !failKind}
              onClick={() => act("worker_inspect", { p_receipt_no: d.receipt_no, p: { checklist: checks, recall, result: "fail", fail_kind: failKind, sanitized: false, note } }, "불합격으로 보냈어요. 담당자가 확인해요.")}
              className="mt-2 w-full rounded-xl bg-danger-600 py-4 text-lg font-bold text-white disabled:opacity-40"
            >
              ✕ 불합격 · 담당자 확인 요청
            </button>
          </div>
        </>
      )}

      {d.status === "awaiting_approval" && <p className="rounded-xl bg-amber-100 p-4 text-center text-lg font-semibold text-amber-900">담당자 최종 승인을 기다리고 있어요</p>}
      {d.status === "passed" && <p className="rounded-xl bg-success-50 p-4 text-center text-lg font-semibold text-success-700">✓ 대여 물품으로 등록됐어요</p>}
    </section>
  );
}

const GOODS_LABEL: Record<string, string> = {
  submitted: "반입 대기",
  received: "검수 대기",
  inspecting: "검수 완료",
  approved: "승인",
  published: "나눔터 등록",
  rejected: "반려",
  expired: "기한 만료",
};

function GoodsTask({ g, busy, act }: { g: Extract<Lookup, { kind: "goods" }>; busy: boolean; act: Act }) {
  const [checks, setChecks] = useState<Record<string, boolean>>({});
  const [note, setNote] = useState("");
  const cat = categoryOf(g.category);
  const canInspect = g.status === "received" || (g.status === "inspecting" && !g.inspection);
  const allOk = GOODS_CHECKS.every(([k]) => checks[k]);

  return (
    <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
      <Header
        icon={cat?.icon ?? "📦"}
        title={g.item}
        sub={`${cat?.label ?? "개인 물품"} · 접수번호 ${g.receipt_no} · ${g.depot}${g.is_demo ? " · 🧪테스트" : ""}`}
        status={GOODS_LABEL[g.status] ?? g.status}
      />
      <dl className="grid grid-cols-[6rem_1fr] gap-y-1.5 text-base">
        <dt className="text-gray-500">물품명</dt>
        <dd className="font-semibold">{g.model ?? "-"}</dd>
        <dt className="text-gray-500">제조연도</dt>
        <dd className="font-semibold">{g.made_year ?? "모름"}</dd>
        <dt className="text-gray-500">신청 상태</dt>
        <dd className="font-semibold">{g.condition}</dd>
        <dt className="text-gray-500">설명</dt>
        <dd>{g.description ?? "-"}</dd>
        <dt className="text-gray-500">전달</dt>
        <dd>{g.delivery === "pickup" ? `방문 수거 · ${g.pickup_time ?? "시간 미정"}` : `직접 반입 · 기한 ${fmtDay(g.expires_at)}`}</dd>
      </dl>
      {g.photos.length > 0 && (
        <div className="flex gap-2 overflow-x-auto">
          {g.photos.map((p) => (
            // eslint-disable-next-line @next/next/no-img-element
            <img key={p} src={photoUrl(p)} alt="등록 물품 사진" className="h-24 w-24 shrink-0 rounded-xl object-cover" />
          ))}
        </div>
      )}
      {cat && (
        <details className="rounded-xl bg-amber-50 p-3 text-base text-amber-900">
          <summary className="cursor-pointer font-semibold">{cat.label}에서 받지 않는 물품</summary>
          <ul className="mt-1 list-disc pl-5 text-sm">
            {cat.excluded.map((x) => (
              <li key={x}>{x}</li>
            ))}
          </ul>
        </details>
      )}

      {g.status === "submitted" && (
        <button disabled={busy} onClick={() => act("worker_goods_receive", { p_receipt_no: g.receipt_no }, "반입 확인했어요. 물품에 접수번호 라벨을 붙여 주세요.")} className={`${bigBtn} bg-primary-500 text-white`}>
          📦 반입 확인
        </button>
      )}

      {canInspect && (
        <>
          <div className="space-y-2">
            {GOODS_CHECKS.map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setChecks((c) => ({ ...c, [k]: !c[k] }))}
                aria-pressed={!!checks[k]}
                className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-4 text-left text-lg font-semibold ${checks[k] ? "border-success-600 bg-success-50 text-success-700" : "border-gray-300 text-gray-800"}`}
              >
                <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg text-xl ${checks[k] ? "bg-success-600 text-white" : "bg-gray-200"}`}>{checks[k] ? "✓" : ""}</span>
                {label}
              </button>
            ))}
          </div>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} placeholder="메모 (예: 구성품 1개 부족)" className="w-full rounded-xl border-2 border-gray-300 p-3 text-base" />
          <button
            disabled={busy || !allOk}
            onClick={() => act("worker_goods_inspect", { p_receipt_no: g.receipt_no, p: { checklist: checks, result: "pass", note } }, "합격으로 보냈어요. 담당자 승인을 기다려요.")}
            className={`${bigBtn} bg-success-600 text-white`}
          >
            ✓ 합격 · 담당자 승인 요청
          </button>
          <button
            disabled={busy}
            onClick={() => act("worker_goods_inspect", { p_receipt_no: g.receipt_no, p: { checklist: checks, result: "fail", note } }, "불합격으로 보냈어요. 담당자가 확인해요.")}
            className="w-full rounded-xl bg-danger-600 py-4 text-lg font-bold text-white disabled:opacity-40"
          >
            ✕ 불합격 · 담당자 확인 요청
          </button>
        </>
      )}

      {g.status === "inspecting" && g.inspection && (
        <p className={`rounded-xl p-4 text-center text-lg font-semibold ${g.inspection.result === "pass" ? "bg-amber-100 text-amber-900" : "bg-danger-50 text-danger-700"}`}>
          {g.inspection.result === "pass" ? "✓ 합격 · " : "✕ 불합격 · "}담당자 확인을 기다리고 있어요 ({g.inspection.worker})
        </p>
      )}
      {(g.status === "approved" || g.status === "published") && (
        <p className="rounded-xl bg-success-50 p-4 text-center text-lg font-semibold text-success-700">✓ {g.status === "published" ? "나눔터에 등록됐어요" : "담당자가 승인했어요"}</p>
      )}
      {g.status === "expired" && <p className="rounded-xl bg-gray-100 p-4 text-center text-lg text-gray-700">반입 기한이 지났어요. 물품이 왔다면 담당자에게 알려 주세요.</p>}
    </section>
  );
}

const ASSET_LABEL: Record<string, string> = {
  available: "대여 가능",
  reserved: "수령 대기",
  rented: "대여중",
  sanitizing: "소독중",
  inspecting: "검수·수리중",
  retired: "폐기",
};

function AssetTask({ a, busy, act }: { a: Extract<Lookup, { kind: "asset" }>; busy: boolean; act: Act }) {
  const [damaged, setDamaged] = useState(false);
  return (
    <section className="space-y-4 rounded-2xl bg-white p-5 shadow-sm">
      <Header icon={a.icon} title={a.item} sub={`물품번호 ${a.asset_no} · ${a.depot}`} status={ASSET_LABEL[a.status] ?? a.status} />
      <p className="text-base text-gray-700">
        {a.model ?? ""} {a.made_year ? `(${a.made_year}년)` : ""} · 지금까지 {a.rental_count}가정 사용
      </p>
      {a.rental && (
        <p className="rounded-xl bg-gray-100 p-3 text-base">
          대여번호 <b className="font-mono">{a.rental.rental_no}</b> · 수령 {fmtDay(a.rental.start_date)} · 반납 예정 {fmtDay(a.rental.due_date)}
        </p>
      )}
      {a.status === "reserved" && (
        <button disabled={busy} onClick={() => act("worker_handover", { p_code: a.asset_no }, "물품을 전달했어요. 반납 예정일이 안내돼요.")} className={`${bigBtn} bg-primary-500 text-white`}>
          🤝 물품 전달 (수령 확인)
        </button>
      )}
      {a.status === "rented" && (
        <>
          <button type="button" onClick={() => setDamaged(!damaged)} aria-pressed={damaged} className={`w-full rounded-xl border-2 py-3 text-lg font-semibold ${damaged ? "border-danger-600 bg-danger-50 text-danger-700" : "border-gray-300"}`}>
            {damaged ? "⚠ 파손 있음" : "파손 없음 (누르면 파손 있음)"}
          </button>
          <button disabled={busy} onClick={() => act("worker_return", { p_code: a.asset_no, p_damaged: damaged, p_note: null }, "반납 확인했어요. 세척·소독 후 '소독 완료'를 눌러 주세요.")} className={`${bigBtn} bg-gray-900 text-white`}>
            ↩ 반납 확인
          </button>
        </>
      )}
      {a.status === "sanitizing" && (
        <button disabled={busy} onClick={() => act("worker_sanitized", { p_asset_no: a.asset_no }, "소독 완료! 다시 대여 가능해요.")} className={`${bigBtn} bg-success-600 text-white`}>
          🧼 소독 완료 → 대여 가능
        </button>
      )}
    </section>
  );
}

// QR 라벨 스캔: 브라우저 BarcodeDetector가 있으면 카메라로, 없으면 번호 입력 안내
function QrScanner({ onClose, onCode }: { onClose: () => void; onCode: (c: string) => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const supported = typeof window !== "undefined" && "BarcodeDetector" in window && !!navigator.mediaDevices?.getUserMedia;
  const [error, setError] = useState<string | null>(supported ? null : "이 기기·브라우저에서는 카메라 QR 스캔을 쓸 수 없어요. 라벨의 번호를 입력해 주세요.");

  useEffect(() => {
    if (!supported) return;
    let stream: MediaStream | null = null;
    let timer: ReturnType<typeof setInterval> | null = null;
    const Detector = (window as unknown as { BarcodeDetector: new (o: { formats: string[] }) => { detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]> } }).BarcodeDetector;
    const detector = new Detector({ formats: ["qr_code"] });
    navigator.mediaDevices
      .getUserMedia({ video: { facingMode: "environment" } })
      .then((s) => {
        stream = s;
        if (videoRef.current) {
          videoRef.current.srcObject = s;
          videoRef.current.play();
        }
        timer = setInterval(async () => {
          if (!videoRef.current) return;
          const found = await detector.detect(videoRef.current).catch(() => []);
          if (found[0]?.rawValue) onCode(found[0].rawValue);
        }, 400);
      })
      .catch(() => setError("카메라를 쓸 수 없어요. 번호를 입력해 주세요."));
    return () => {
      if (timer) clearInterval(timer);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [supported, onCode]);

  return (
    <div className="rounded-2xl bg-gray-900 p-4 text-white">
      {error ? <p className="text-base">{error}</p> : <video ref={videoRef} className="aspect-square w-full rounded-xl bg-black object-cover" muted playsInline />}
      <button onClick={onClose} className="mt-3 w-full rounded-xl bg-white py-3 text-lg font-bold text-gray-900">
        닫기
      </button>
    </div>
  );
}
