"use client";

import Link from "next/link";
import { Fragment, useCallback, useEffect, useRef, useState } from "react";
import { isBabyItem } from "@/lib/baby";
import { applyStatusClass, bookingLabel, categoryOf, SOURCE_LABEL } from "@/lib/categories";
import { locateUser } from "@/lib/location";
import type { AskEvent, AskRequest, AskTurn, Recommendation } from "@/lib/ai-search/types";
import type { UserLocation } from "@/lib/types";
import ReservationStatus from "./ReservationStatus";

const EXAMPLES = [
  "이번 주 토요일에 풋살 할 수 있는 곳 알려줘",
  "주말에 10명 정도 회의할 수 있는 곳",
  "캠핑 텐트 빌릴 수 있는 곳 있어?",
  "평일 저녁에 배드민턴 칠 체육관",
];


type Exchange = {
  question: string;
  statuses: string[];
  answer: string;
  cards: Recommendation[];
  followups: string[]; // AI가 제안한 이어서 물어볼 질문
  model?: string; // 답한 모델 (두 번째 모델로 비교할 때 표시)
  actions: { label: string; href: string }[]; // 바로 가기 버튼 (예: 바꿈터 '구해요' 글쓰기)
  error: string | null;
  done: boolean;
};

export default function AiSearch({ initialQuery, engine = "main" }: { initialQuery?: string; engine?: "main" | "alt" }) {
  const [text, setText] = useState("");
  const [exchanges, setExchanges] = useState<Exchange[]>([]);
  const [user, setUser] = useState<UserLocation | null>(null);
  const [locating, setLocating] = useState(true);
  const locationRef = useRef<Promise<UserLocation | null> | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const busy = exchanges.some((e) => !e.done);

  const update = (index: number, patch: (e: Exchange) => Partial<Exchange>) =>
    setExchanges((list) => list.map((e, i) => (i === index ? { ...e, ...patch(e) } : e)));

  const ask = useCallback(
    async (question: string, previous: Exchange[]) => {
      const index = previous.length;
      setText("");
      setExchanges([...previous, { question, statuses: [], answer: "", cards: [], followups: [], actions: [], error: null, done: false }]);

      // 질문에 지역이 없을 때 쓸 위치 (처음 한 번만 요청)
      locationRef.current ??= locateUser();
      const loc = await locationRef.current;
      setUser(loc);
      setLocating(false);

      const history: AskTurn[] = previous
        .filter((e) => e.answer)
        .flatMap((e) => [
          { role: "user" as const, content: e.question },
          { role: "assistant" as const, content: e.answer },
        ]);
      const body: AskRequest = {
        question,
        history,
        location: loc && { lat: loc.lat, lng: loc.lng, method: loc.method, label: loc.label },
        engine,
      };

      try {
        const res = await fetch("/api/ask", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
        if (!res.ok || !res.body) {
          const data = await res.json().catch(() => ({}));
          throw new Error(data.error ?? "AI 검색에 실패했어요.");
        }

        const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
        let buffer = "";
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += value;
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const event = JSON.parse(line) as AskEvent;
            if (event.type === "status") update(index, (e) => ({ statuses: [...e.statuses, event.text] }));
            else if (event.type === "text") update(index, (e) => ({ answer: e.answer + event.delta }));
            else if (event.type === "cards") update(index, () => ({ cards: event.items }));
            else if (event.type === "followups") update(index, () => ({ followups: event.items }));
            else if (event.type === "actions") update(index, () => ({ actions: event.items }));
            else if (event.type === "error") update(index, () => ({ error: event.message }));
            else if (event.type === "done" && event.model) update(index, () => ({ model: event.model }));
          }
        }
      } catch (e) {
        update(index, () => ({ error: e instanceof Error ? e.message : "AI 검색에 실패했어요." }));
      } finally {
        update(index, () => ({ done: true }));
      }
    },
    [engine],
  );

  // 홈에서 넘어온 질문은 바로 묻는다. 위치 권한도 미리 요청해 둔다
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    locationRef.current ??= locateUser();
    locationRef.current.then((loc) => {
      setUser(loc);
      setLocating(false);
    });
    if (initialQuery && handledRef.current !== initialQuery) {
      handledRef.current = initialQuery;
      ask(initialQuery, []);
    }
  }, [ask, initialQuery]);

  // 새 질문을 하거나 추천 카드가 나오면 아래로
  const lastCardCount = exchanges.at(-1)?.cards.length;
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [exchanges.length, lastCardCount]);

  const submit = (q: string) => {
    if (q.trim() && !busy) ask(q.trim(), exchanges);
  };

  const form = (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        submit(text);
      }}
      className="flex gap-2"
    >
      <input
        value={text}
        onChange={(e) => setText(e.target.value)}
        maxLength={300}
        placeholder={exchanges.length ? "이어서 물어보세요" : "예) 이번 주 토요일에 풋살 할 수 있는 곳 알려줘"}
        aria-label="AI에게 질문하기"
        className="min-w-0 flex-1 rounded-xl border-2 border-gray-500 bg-white px-4 py-3 text-base outline-none placeholder:text-gray-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
      />
      <button
        disabled={busy || !text.trim()}
        className="shrink-0 rounded-xl bg-primary-500 px-5 font-semibold text-white hover:bg-primary-600 disabled:bg-gray-300"
      >
        {busy ? "찾는 중" : "질문"}
      </button>
    </form>
  );

  return (
    <main className="flex flex-1 flex-col bg-gray-50">
      <div className="mx-auto flex w-full max-w-3xl flex-1 flex-col px-4 py-6 md:py-10">
        {exchanges.length === 0 ? (
          <section className="my-auto">
            <p className="text-sm font-semibold text-primary-600">AI 검색</p>
            <h1 className="mt-1 text-2xl font-bold text-gray-900 md:text-3xl">무엇을 찾고 계세요?</h1>
            <p className="mt-2 text-gray-600">
              말하듯이 물어보세요. 서로서로에 모인 공공·민간 공유자원에서 찾아, 예약할 수 있는 곳까지 안내해 드려요.
            </p>
            <div className="mt-6">{form}</div>
            <div className="mt-4 flex flex-wrap gap-2">
              {EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  onClick={() => submit(ex)}
                  className="rounded-full border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:border-primary-400 hover:text-primary-700"
                >
                  {ex}
                </button>
              ))}
            </div>
            <LocationNote locating={locating} user={user} />
          </section>
        ) : (
          <>
            <ol className="flex-1 space-y-8">
              {exchanges.map((e, i) => (
                <ExchangeView
                  key={i}
                  exchange={e}
                  isLast={i === exchanges.length - 1}
                  showModel={engine === "alt"}
                  onFollowUp={submit}
                />
              ))}
            </ol>
            <div ref={bottomRef} />
            <div className="sticky bottom-0 -mx-4 mt-6 border-t border-gray-200 bg-gray-50/95 px-4 py-3 backdrop-blur">
              {form}
              <LocationNote locating={locating} user={user} />
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function ExchangeView({
  exchange: e,
  isLast,
  showModel,
  onFollowUp,
}: {
  exchange: Exchange;
  isLast: boolean;
  showModel: boolean;
  onFollowUp: (q: string) => void;
}) {
  const waiting = !e.done && !e.answer;
  return (
    <li>
      <p className="ml-auto w-fit max-w-[85%] rounded-2xl rounded-br-sm bg-primary-500 px-4 py-2.5 text-white">
        {e.question}
      </p>

      <div className="mt-4 rounded-2xl rounded-tl-sm border border-gray-200 bg-white p-4 md:p-5">
        {/* 진행 상황: 어느 범위에서 찾았는지 보여 준다 */}
        {(waiting || e.statuses.length > 0) && (
          <ul className="mb-3 space-y-1 text-sm text-gray-500" aria-live="polite">
            {e.statuses.length === 0 && <li className="animate-pulse">질문을 이해하는 중…</li>}
            {e.statuses.map((s, i) => {
              const current = waiting && i === e.statuses.length - 1;
              return (
                <li key={i} className={current ? "animate-pulse text-primary-700" : ""}>
                  {current ? "🔍" : "✓"} {s}
                </li>
              );
            })}
          </ul>
        )}

        {e.answer && (
          <div className="space-y-2 leading-relaxed text-gray-800">
            <Answer text={e.answer} />
            {!e.done && <span className="inline-block h-4 w-1.5 animate-pulse bg-primary-400 align-middle" />}
          </div>
        )}

        {e.error && <p className="mt-2 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">{e.error}</p>}

        {e.done && e.actions.length > 0 && (
          <div className="mt-3 flex flex-wrap gap-2">
            {e.actions.map((a) => (
              <Link key={a.href} href={a.href} className="rounded-lg border border-primary-300 bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-800 hover:bg-primary-100">
                {a.label} →
              </Link>
            ))}
          </div>
        )}

        {e.cards.length > 0 && (
          <div className="mt-4">
            <ol className="space-y-3">
              {e.cards.map((c, i) => (
                <RecommendationCard key={c.resource.id} rank={i + 1} item={c} />
              ))}
            </ol>
            <p className="mt-3 text-xs text-gray-500">
              ⓘ 날짜·시간별로 남은 자리는 예약 페이지에서 확인돼요. &lsquo;신청 가능&rsquo;은 공유누리에서 방금 확인한 상태예요. 서울시 체육시설의
              시간대는 내부 테스트용 예시 데이터예요.
            </p>
          </div>
        )}
      </div>

      {e.done && e.model && showModel && <p className="mt-2 text-xs text-gray-500">응답 모델: {e.model} (두 번째 모델)</p>}
      {/* 이어 묻기는 AI가 이번 질문에 맞게 제안했을 때만 (고정 문구는 질문과 어긋나 뺐다) */}
      {isLast && e.done && !e.error && e.followups.length > 0 && (
        <div className="mt-3">
          <p className="mb-1.5 text-xs font-semibold text-gray-600">이렇게 이어서 물어보세요</p>
          <div className="flex flex-wrap gap-2">
            {e.followups.map((q) => (
              <button
                key={q}
                onClick={() => onFollowUp(q)}
                className="rounded-full border border-primary-300 bg-primary-50 px-3 py-1 text-sm font-medium text-primary-800 hover:border-primary-400 hover:text-primary-700"
              >
                ↳ {q}
              </button>
            ))}
          </div>
        </div>
      )}
    </li>
  );
}

// 답변 서식: **굵게**와 "- " 목록만
function Answer({ text }: { text: string }) {
  const inline = (line: string) =>
    line.split(/(\*\*[^*]+\*\*)/g).map((part, i) =>
      part.startsWith("**") && part.endsWith("**") ? <strong key={i}>{part.slice(2, -2)}</strong> : <Fragment key={i}>{part}</Fragment>,
    );

  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    const list = /^[-•]\s/.test(line);
    const content = list ? line.replace(/^[-•]\s+/, "") : line;
    const last = blocks.at(-1);
    if (last && last.list && list) last.lines.push(content);
    else blocks.push({ list, lines: [content] });
  }

  return blocks.map((b, i) =>
    b.list ? (
      <ul key={i} className="list-disc space-y-1 pl-5">
        {b.lines.map((l, j) => (
          <li key={j}>{inline(l)}</li>
        ))}
      </ul>
    ) : (
      <p key={i}>{inline(b.lines[0])}</p>
    ),
  );
}

function RecommendationCard({ rank, item }: { rank: number; item: Recommendation }) {
  const r = item.resource;
  const cat = categoryOf(r.category);
  const distance =
    r.distance_km != null
      ? r.distance_km < 1
        ? `${Math.round(r.distance_km * 1000)}m`
        : `${r.distance_km.toFixed(1)}km`
      : null;

  return (
    <li className="rounded-xl border border-gray-200 p-4">
      <div className="flex items-start gap-3">
        <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-primary-50 text-sm font-bold text-primary-700">
          {rank}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2 py-0.5 text-gray-700">
              <span className="h-2 w-2 rounded-full" style={{ background: cat.color }} />
              {cat.label}
            </span>
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">{SOURCE_LABEL[r.source]}</span>
            {r.apply_status ? (
              <span className={`rounded-full px-2 py-0.5 font-semibold ${applyStatusClass(r.apply_status)}`}>{r.apply_status}</span>
            ) : item.bookable === true ? (
              <span className="rounded-full bg-success-50 px-2 py-0.5 font-medium text-success-700">신청 가능</span>
            ) : null}
            {!r.apply_status && item.bookable === false && (
              <span className="rounded-full bg-danger-50 px-2 py-0.5 font-medium text-danger-700">현재 신청 불가</span>
            )}
            {item.free === true && (
              <span className="rounded-full bg-primary-50 px-2 py-0.5 font-medium text-primary-700">무료</span>
            )}
            {distance && <span className="ml-auto font-medium text-primary-700">{distance}</span>}
          </div>

          <h3 className="mt-1.5 font-semibold text-gray-900">{r.name}</h3>
          {r.address && <p className="mt-0.5 text-sm text-gray-500">{r.address}</p>}
          <p className="mt-2 text-sm text-gray-800">{item.reason}</p>
          {item.tip && <p className="mt-1 text-sm text-amber-800">💡 {item.tip}</p>}

          {/* 나눔터 카드와 같은 '예약 현황' 칸 */}
          <ReservationStatus resource={r} focusDate={item.slotDate} />

          <div className="mt-3 flex flex-wrap gap-2">
            {isBabyItem(r) ? null : r.booking_url ? (
              <a
                href={r.booking_url}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded-lg bg-primary-500 px-4 py-2 text-sm font-semibold text-white hover:bg-primary-600"
              >
                {bookingLabel(r.source)} →
              </a>
            ) : (
              r.contact && <span className="rounded-lg bg-gray-100 px-3 py-2 text-sm text-gray-700">문의 {r.contact}</span>
            )}
            <Link
              href={`/share?q=${encodeURIComponent(r.name)}`}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm text-gray-700 hover:bg-gray-50"
            >
              지도에서 보기
            </Link>
          </div>
        </div>
      </div>
    </li>
  );
}

function LocationNote({ locating, user }: { locating: boolean; user: UserLocation | null }) {
  const message = locating
    ? "📍 가까운 곳부터 찾으려고 위치를 확인하고 있어요. 위치 권한을 허용해 주세요."
    : user?.method === "gps"
      ? "📍 지역을 말하지 않으면 현재 위치에서 가까운 곳부터 찾아요. 위치는 저장하지 않습니다."
      : user?.method === "ip"
        ? `📍 위치 권한이 없어 대략적 위치${user.label ? `(${user.label})` : ""}를 기준으로 찾아요.`
        : "📍 위치를 몰라 전국에서 찾아요. 질문에 지역을 넣으면 더 정확해요.";
  return <p className="mt-3 text-xs text-gray-500">{message}</p>;
}
