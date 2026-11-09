"use client";

import dynamic from "next/dynamic";
import { type ReactNode, useCallback, useEffect, useRef, useState } from "react";
import ResourceCard from "./ResourceCard";
import { categoryOf, SIDO_LIST } from "@/lib/categories";
import { groupCategories, groupOf, locate as locateTaxon, TAXONOMY, type GroupKey } from "@/lib/taxonomy";
import { locateUser } from "@/lib/location";
import { parseQuery, type ParsedQuery } from "@/lib/query-parser";
import { logSearch, PAGE_SIZE, searchNearbyExpanding, searchResources } from "@/lib/resources";
import { getWeekSummaries, hasSlots, type WeekSummary } from "@/lib/slots";
import { getBabyStock, isBabyItem, type BabyStock } from "@/lib/baby";
import type { Category, Resource, SearchParams, UserLocation } from "@/lib/types";

// Leaflet은 브라우저에서만 동작
const ResourceMap = dynamic(() => import("./ResourceMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-gray-400">지도 불러오는 중…</div>,
});

// nearby: 지역 대신 내 위치 기준으로 찾기 / group: 중분류(공간·물품·교육·강좌) 전체 / sub: 물품 소분류
type Filters = Omit<SearchParams, "near" | "categoryIn"> & { nearby?: boolean; group?: GroupKey };

const NEAR = "__near";

const EXAMPLES = ["광진구 주차장", "광진구 회의실", "광진구 풋살장", "광진구 텐트", "광진구 전동드릴"];

// view: list = 카드형 목록 (나눔터 기본), map = 목록 + 지도 (나눔터 > 지도로 보기)
export default function Explorer({
  initialQuery,
  initialCategory,
  initialSub,
  initialGroup,
  view: initialView = "list",
}: {
  initialQuery?: string;
  initialCategory?: Category;
  initialSub?: string;
  initialGroup?: GroupKey;
  view?: "list" | "map";
}) {
  const [view, setView] = useState(initialView);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<ParsedQuery | null>(null);
  const [filters, setFilters] = useState<Filters>({});
  const [started, setStarted] = useState(false); // 조건을 하나라도 골라 검색했는지 (그 전에는 시작 안내)
  const [items, setItems] = useState<Resource[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Resource | null>(null);
  const [relaxed, setRelaxed] = useState<string | null>(null);
  const [user, setUser] = useState<UserLocation | null>(null);
  const [locating, setLocating] = useState(false);
  const [locateFailed, setLocateFailed] = useState(false);
  const [radiusKm, setRadiusKm] = useState<number | null>(null);
  const [slotSummaries, setSlotSummaries] = useState<Map<string, WeekSummary> | null>(null); // null: 불러오는 중
  const [babyStock, setBabyStock] = useState<Map<string, BabyStock> | null>(null);

  const run = useCallback(async (f: Filters, loc: UserLocation | null, queryText?: string) => {
    setStarted(true);
    setLoading(true);
    setError(null);
    setSelected(null);
    setRelaxed(null);
    try {
      const { nearby, group, ...rest } = f;
      // 중분류만 고르면 그 아래 분류 전체 (예: 공간 = 회의실·강의실·체육시설·문화·주차장·기타 공간)
      const params: SearchParams = { ...rest, categoryIn: !rest.category && group ? groupCategories(group) : undefined };
      const search = async (p: SearchParams) => {
        if (nearby && loc) return searchNearbyExpanding(p, loc.lat, loc.lng);
        return { ...(await searchResources(p)), radiusKm: null };
      };

      let result = await search(params);
      if (queryText) logSearch({ query: queryText, category: params.category ?? group, sido: params.sido, result_count: result.total });

      // 질문 검색에서 결과가 없으면 검색어 → 시군구 순으로 조건을 넓혀 가까운 대안을 보여 준다
      if (queryText && result.total === 0) {
        for (const [label, drop] of [
          ["검색어", { keyword: undefined }],
          ["검색어·시군구", { keyword: undefined, sigungu: undefined }],
        ] as const) {
          const wider = { ...params, ...drop };
          if (JSON.stringify(wider) === JSON.stringify(params)) continue;
          result = await search(wider);
          if (result.total > 0) {
            setRelaxed(`정확히 맞는 자원이 없어 ${label} 조건을 빼고 찾았어요.`);
            break;
          }
        }
      }

      setItems(result.items);
      setTotal(result.total);
      setRadiusKm(result.radiusKm);

      // 서울시 체육시설의 7일 예약 현황을 한 번에 (카드마다 따로 부르지 않게)
      const slotIds = result.items.filter(hasSlots).map((r) => r.id);
      setSlotSummaries(slotIds.length ? null : new Map());
      if (slotIds.length) {
        getWeekSummaries(slotIds)
          .then(setSlotSummaries)
          .catch(() => setSlotSummaries(new Map()));
      }
      // 육아용품 대여 현황도 한 번에
      const babyIds = result.items.filter(isBabyItem).map((r) => r.id);
      setBabyStock(babyIds.length ? null : new Map());
      if (babyIds.length) {
        getBabyStock(babyIds)
          .then(setBabyStock)
          .catch(() => setBabyStock(new Map()));
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "검색 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  // 위치는 '내 주변'을 고를 때만 묻는다 (들어오자마자 묻지 않아 첫 화면이 빠르다)
  const locate = useCallback(async () => {
    setLocating(true);
    setLocateFailed(false);
    const loc = await locateUser();
    setLocating(false);
    setLocateFailed(!loc);
    setUser(loc);
    return loc;
  }, []);

  const submit = useCallback(
    (q: string, loc: UserLocation | null) => {
      setText(q);
      const p = parseQuery(q);
      setParsed(p);
      // 질문에 지역이 없으면 내 위치 기준으로 찾는다
      const hasRegion = Boolean(p.sido || p.sigungu);
      const next: Filters = {
        keyword: p.keyword,
        category: p.category,
        sido: p.sido,
        sigungu: p.sigungu,
        nearby: !hasRegion && Boolean(loc),
      };
      setFilters(next);
      run(next, loc, q);
    },
    [run],
  );

  // 들어오면 바로 검색하지 않고 시작 안내를 보여 준다. 홈에서 넘어온 검색어·분류가 있으면 그것으로 바로 찾는다
  // 페이지를 다시 열 때(뒤로가기 등)는 effect가 다시 실행되므로, 같은 요청이면 건너뛰어 화면 상태를 유지한다
  const handledRef = useRef<string | null>(null);
  useEffect(() => {
    const key = `${initialQuery ?? ""}|${initialCategory ?? ""}|${initialSub ?? ""}|${initialGroup ?? ""}`;
    if (handledRef.current === key) return;
    handledRef.current = key;

    // effect 안에서 바로 상태를 바꾸지 않도록 다음 틱에 실행
    queueMicrotask(() => {
      if (initialQuery) submit(initialQuery, null);
      else if (initialCategory || initialGroup) {
        const found = locateTaxon(initialCategory, initialSub);
        const next: Filters = { group: found.group?.key ?? initialGroup, category: initialCategory, sub: initialCategory === "goods" ? initialSub : undefined };
        setFilters(next);
        run(next, null);
      }
    });
  }, [run, submit, initialQuery, initialCategory, initialSub, initialGroup]);

  // 조건(분류·지역·검색어·출처·내 주변)이 하나도 없으면 전체를 불러오지 않고 시작 안내로 돌아간다
  const updateFilter = (patch: Partial<Filters>, loc: UserLocation | null = user) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setParsed(null);
    if (!(next.group || next.category || next.sub || next.keyword || next.sido || next.sigungu || next.source || next.nearby)) {
      setStarted(false);
      setItems([]);
      setTotal(0);
      setError(null);
      return;
    }
    run(next, loc);
  };

  const nearMe = async () => {
    const loc = user ?? (await locate());
    if (loc) updateFilter({ nearby: true, sido: undefined, sigungu: undefined }, loc);
  };

  const regionValue = filters.nearby && user ? NEAR : (filters.sido ?? "");

  // 목록 ↔ 지도: 페이지를 옮기지 않고 같은 화면에서 바꿔 검색 조건·결과를 그대로 둔다
  // (주소는 /share ↔ /share/map으로만 바꿔 새로고침하면 같은 화면이 열리게 한다)
  const switchView = () => {
    const next = view === "list" ? "map" : "list";
    setView(next);
    const params = new URLSearchParams();
    if (text.trim()) params.set("q", text.trim());
    else if (filters.category) {
      params.set("category", filters.category);
      if (filters.sub) params.set("sub", filters.sub);
    } else if (filters.group) params.set("group", filters.group);
    window.history.replaceState(null, "", `${next === "map" ? "/share/map" : "/share"}${params.size ? `?${params}` : ""}`);
  };
  const switchLabel = view === "list" ? "🗺️ 지도로 보기" : "☰ 카드 목록으로";

  const summary = (
    <div className="flex items-center justify-between gap-3 py-3 text-sm text-gray-600">
      <span>
        {loading ? (
          "찾는 중…"
        ) : (
          <>
            {radiusKm && <span className="text-primary-700">반경 {radiusKm}km · </span>}
            검색 결과 <strong className="text-gray-900">{total.toLocaleString()}</strong>건
          </>
        )}
        {!loading && total >= PAGE_SIZE && <span className="text-gray-400"> (상위 {PAGE_SIZE}건 표시)</span>}
      </span>
      <span className="flex shrink-0 items-center gap-2">
        <select
          aria-label="자료 출처"
          value={filters.source ?? ""}
          onChange={(e) => updateFilter({ source: (e.target.value || undefined) as SearchParams["source"] })}
          className="rounded-lg border border-gray-300 bg-white px-2 py-1.5 text-sm text-gray-700"
        >
          <option value="">모든 출처</option>
          <option value="eshare">공유누리</option>
          <option value="seoul">서울시 공공예약</option>
          <option value="opendata">공공데이터</option>
          <option value="private">민간</option>
          <option value="local">지자체 등록</option>
        </select>
        <button onClick={switchView} className="rounded-lg border border-gray-300 bg-white px-3 py-1.5 font-medium text-gray-700 hover:bg-gray-50">
          {switchLabel}
        </button>
      </span>
    </div>
  );

  const notices = (
    <>
      {error && <li className="col-span-full rounded-lg bg-danger-50 p-4 text-sm text-danger-700">{error}</li>}
      {relaxed && !loading && (
        <li className="col-span-full rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{relaxed}</li>
      )}
      {!loading && !error && items.length === 0 && (
        <li className="col-span-full rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
          조건에 맞는 자원이 없습니다.
          <br />
          지역을 넓히거나 분류를 바꿔 보세요.
        </li>
      )}
    </>
  );

  // 첫 화면: 중분류(공간·물품·교육·강좌)마다 소분류 타일. 모음터와 같은 분류다
  const startGuide = (
    <div className="mx-auto max-w-5xl space-y-6 py-6">
      {TAXONOMY.map((g) => (
        <section key={g.key} aria-labelledby={`grp-${g.key}`}>
          <div className="mb-2 flex items-baseline justify-between gap-2">
            <h2 id={`grp-${g.key}`} className="text-lg font-bold text-gray-900">
              <span aria-hidden>{g.icon}</span> {g.label} <span className="ml-1 text-sm font-normal text-gray-500">{g.share}</span>
            </h2>
            {g.items.length > 1 && (
              <button onClick={() => updateFilter({ group: g.key, category: undefined, sub: undefined })} className="shrink-0 text-sm font-semibold text-primary-700 hover:underline">
                {g.label} 전체 →
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
            {g.items.map((i) => (
              <button
                key={i.key}
                onClick={() => updateFilter({ group: g.key, category: i.category, sub: i.sub })}
                className="rounded-xl border border-gray-200 bg-white px-3 py-4 text-center transition hover:border-primary-500 hover:bg-primary-50"
              >
                <span aria-hidden className="text-2xl">
                  {i.icon}
                </span>
                <span className="mt-1 block text-sm font-semibold text-gray-900">{i.label}</span>
                <span className="block text-xs text-gray-500">{i.desc}</span>
              </button>
            ))}
          </div>
        </section>
      ))}
      <div className="flex flex-wrap justify-center gap-2 pt-2">
        <button onClick={nearMe} disabled={locating} className="rounded-full border border-primary-200 bg-primary-50 px-4 py-2 text-sm font-semibold text-primary-800 hover:border-primary-500 disabled:opacity-60">
          📍 {locating ? "위치 확인 중…" : "내 주변에서 찾기"}
        </button>
        <button onClick={switchView} className="rounded-full border border-gray-300 bg-white px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50">
          {switchLabel}
        </button>
      </div>
    </div>
  );

  const cards = items.map((r) => (
    <ResourceCard
      key={r.id}
      resource={r}
      selected={selected?.id === r.id}
      onSelect={() => setSelected(selected?.id === r.id ? null : r)}
      slotSummary={slotSummaries ? (slotSummaries.get(r.id) ?? null) : undefined}
      babyStock={babyStock ? (babyStock.get(r.id) ?? null) : undefined}
    />
  ));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 검색 영역 */}
      <section className="border-b border-gray-200 bg-white px-4 py-3 md:px-6 md:py-4">
        {!started && (
          <div className="mx-auto mb-3 max-w-3xl">
            <h1 className="text-2xl font-bold text-gray-900 md:text-3xl">나눔터</h1>
            <p className="mt-1 text-gray-600">공공기관·지자체·이웃이 연 공간과 물품을 찾아 빌려요. 찾는 자원의 종류를 고르거나 검색해 보세요.</p>
          </div>
        )}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (text.trim()) submit(text.trim(), user);
          }}
          className="mx-auto flex max-w-3xl gap-2"
        >
          <input
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder='예) "토요일 주차할 곳", "강남구 회의실"'
            className="flex-1 rounded-xl border-2 border-gray-500 bg-white px-4 py-3 text-base outline-none placeholder:text-gray-500 focus:border-primary-500 focus:ring-2 focus:ring-primary-100"
          />
          <button className="rounded-xl bg-primary-500 px-5 font-semibold text-white hover:bg-primary-600">검색</button>
        </form>

        <div className="mx-auto mt-2 hidden max-w-3xl flex-wrap gap-2 text-sm sm:flex">
          {EXAMPLES.map((ex) => (
            <button
              key={ex}
              onClick={() => submit(ex, user)}
              className="rounded-full bg-gray-100 px-3 py-1 text-gray-600 hover:bg-gray-200"
            >
              {ex}
            </button>
          ))}
        </div>

        {(locating || locateFailed || filters.nearby) && (
          <LocationNotice
            locating={locating}
            user={user}
            onRetry={async () => {
              const loc = await locate();
              if (loc && filters.nearby) run(filters, loc);
            }}
          />
        )}

        {parsed && (
          <p className="mx-auto mt-3 max-w-3xl rounded-lg bg-primary-50 px-3 py-2 text-sm text-primary-900">
            <span className="font-semibold">질문 해석</span> ·{" "}
            {[
              parsed.category && `분류: ${categoryOf(parsed.category).label}`,
              (parsed.sido || parsed.sigungu) && `지역: ${[parsed.sido, parsed.sigungu].filter(Boolean).join(" ")}`,
              !(parsed.sido || parsed.sigungu) && user && "지역: 내 주변",
              parsed.keyword && `검색어: ${parsed.keyword}`,
            ]
              .filter(Boolean)
              .join(" · ") || "조건을 찾지 못해 전체에서 찾습니다"}
            {parsed.free && <span className="ml-1 text-primary-700">(요금 정보는 신청 페이지에서 확인하세요)</span>}
          </p>
        )}

        {/* 분류: 중분류 탭 → 소분류 칩 (모음터와 같은 분류) */}
        <div className="mx-auto mt-3 max-w-5xl">
          <div role="tablist" aria-label="중분류" className="flex items-center gap-1 overflow-x-auto border-b border-gray-200">
            {[{ key: undefined, label: "전체", icon: "🗂️" }, ...TAXONOMY].map((g) => {
              const on = (filters.group ?? undefined) === g.key && !(g.key === undefined && filters.category);
              return (
                <button
                  key={g.label}
                  role="tab"
                  aria-selected={on}
                  onClick={() => updateFilter({ group: g.key as GroupKey | undefined, category: undefined, sub: undefined })}
                  className={`shrink-0 border-b-[3px] px-4 py-2 text-sm font-semibold ${on ? "border-primary-500 text-primary-700" : "border-transparent text-gray-600 hover:text-gray-900"}`}
                >
                  <span aria-hidden>{g.icon}</span> {g.label}
                </button>
              );
            })}
            <span className="ml-auto shrink-0 py-1">
              <select
                aria-label="지역"
                value={regionValue}
                onChange={(e) => {
                  const v = e.target.value;
                  if (v === NEAR) nearMe();
                  else updateFilter({ nearby: false, sido: v || undefined, sigungu: undefined });
                }}
                className="rounded-full border border-gray-400 bg-white px-3 py-1.5 text-sm"
              >
                <option value={NEAR}>📍 내 주변</option>
                <option value="">{started ? "전국" : "지역 선택"}</option>
                {SIDO_LIST.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </span>
          </div>
          {filters.group && (groupOf(filters.group)?.items.length ?? 0) > 1 && (
            <div className="mt-2 flex gap-2 overflow-x-auto pb-1 sm:flex-wrap">
              <button onClick={() => updateFilter({ category: undefined, sub: undefined })} className={chip(!filters.category)}>
                {groupOf(filters.group)!.label} 전체
              </button>
              {groupOf(filters.group)!.items.map((i) => (
                <button
                  key={i.key}
                  onClick={() => updateFilter({ category: i.category, sub: i.sub })}
                  className={chip(filters.category === i.category && (filters.sub ?? undefined) === i.sub)}
                >
                  <span aria-hidden className="mr-1">
                    {i.icon}
                  </span>
                  {i.label}
                </button>
              ))}
            </div>
          )}
        </div>
      </section>

      {view === "list" ? (
        /* 카드형 목록 */
        <section className="min-h-0 flex-1 overflow-y-auto">
          <div className="mx-auto max-w-6xl px-4 pb-8 md:px-6">
            {started ? (
              <>
                {summary}
                <ul className="grid items-start gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {notices}
                  {cards}
                </ul>
              </>
            ) : (
              startGuide
            )}
          </div>
        </section>
      ) : (
        <MapView
          {...{ started, startGuide, summary, notices, cards, items, selected, setSelected, user, loading, total }}
          radiusKm={filters.nearby ? radiusKm : null}
        />
      )}
    </div>
  );
}

// 지도 화면: 넓은 화면은 목록+지도 나란히, 휴대폰은 목록 기본 + 지도 전환
function MapView({
  started,
  startGuide,
  summary,
  notices,
  cards,
  items,
  selected,
  setSelected,
  user,
  loading,
  total,
  radiusKm,
}: {
  started: boolean;
  startGuide: ReactNode;
  summary: ReactNode;
  notices: ReactNode;
  cards: ReactNode;
  items: Resource[];
  selected: Resource | null;
  setSelected: (r: Resource | null) => void;
  user: UserLocation | null;
  loading: boolean;
  total: number;
  radiusKm: number | null;
}) {
  const [mobileView, setMobileView] = useState<"list" | "map">(started ? "map" : "list"); // 검색 결과가 있으면 휴대폰에서도 지도 탭부터
  return (
    <>
      <div className="flex border-b border-gray-200 bg-white md:hidden" role="tablist">
        {(["list", "map"] as const).map((v) => (
          <button
            key={v}
            role="tab"
            aria-selected={mobileView === v}
            onClick={() => setMobileView(v)}
            className={`flex-1 py-2 text-sm font-medium ${
              mobileView === v ? "border-b-2 border-primary-600 text-primary-700" : "text-gray-500"
            }`}
          >
            {v === "list" ? `목록 ${loading ? "" : total.toLocaleString()}` : "지도"}
          </button>
        ))}
      </div>
      <section className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div
          className={`min-h-0 flex-1 flex-col md:flex md:w-[420px] md:flex-none md:border-r md:border-gray-200 ${
            mobileView === "list" ? "flex" : "hidden"
          }`}
        >
          {started ? (
            <>
              <div className="px-4">{summary}</div>
              <ul className="flex-1 space-y-3 overflow-y-auto px-4 pb-6">
                {notices}
                {cards}
              </ul>
            </>
          ) : (
            <div className="overflow-y-auto px-4">{startGuide}</div>
          )}
        </div>
        <div className={`min-h-0 flex-1 md:block ${mobileView === "map" ? "block" : "hidden"}`}>
          <ResourceMap
            items={items}
            selected={selected}
            onSelect={(r) => {
              setSelected(r);
              setMobileView("list"); // 휴대폰에서 지도 핀을 누르면 목록의 상세 카드로
              setTimeout(() => document.getElementById(`card-${r.id}`)?.scrollIntoView({ behavior: "smooth", block: "nearest" }), 50);
            }}
            user={user}
            radiusKm={radiusKm}
          />
        </div>
      </section>
    </>
  );
}

function LocationNotice({
  locating,
  user,
  onRetry,
}: {
  locating: boolean;
  user: UserLocation | null;
  onRetry: () => void;
}) {
  let message: string;
  if (locating) message = "📍 내 주변 공유자원을 보여 드리려고 위치를 확인하고 있어요. 브라우저에서 위치 권한을 허용해 주세요.";
  else if (user?.method === "gps") message = "📍 현재 위치를 기준으로 가까운 자원을 보여 드려요. 위치는 저장하지 않습니다.";
  else if (user?.method === "ip")
    message = `📍 위치 권한이 없어 접속 IP로 찾은 대략적 위치${user.label ? `(${user.label})` : ""}를 기준으로 보여 드려요.`;
  else message = "위치를 확인하지 못했어요. 위치 권한을 허용하거나 지역을 직접 골라 주세요.";

  return (
    <div className="mx-auto mt-3 flex max-w-3xl items-center justify-between gap-3 rounded-lg bg-gray-50 px-3 py-2 text-xs text-gray-600">
      <span>{message}</span>
      {!locating && user?.method !== "gps" && (
        <button onClick={onRetry} className="shrink-0 rounded-md border border-gray-300 bg-white px-2 py-1 hover:bg-gray-100">
          내 위치 다시 찾기
        </button>
      )}
    </div>
  );
}

const chip = (active: boolean) =>
  `shrink-0 whitespace-nowrap rounded-full border px-3 py-1.5 text-sm transition ${
    active ? "border-primary-500 bg-primary-500 text-white" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
  }`;
