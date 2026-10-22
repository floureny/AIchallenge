"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useRef, useState } from "react";
import ResourceCard from "./ResourceCard";
import { CATEGORIES, categoryOf, SIDO_LIST } from "@/lib/categories";
import { locateUser } from "@/lib/location";
import { parseQuery, type ParsedQuery } from "@/lib/query-parser";
import { countBySource, logSearch, PAGE_SIZE, searchNearbyExpanding, searchResources } from "@/lib/resources";
import type { Category, Resource, SearchParams, UserLocation } from "@/lib/types";

// Leaflet은 브라우저에서만 동작
const ResourceMap = dynamic(() => import("./ResourceMap"), {
  ssr: false,
  loading: () => <div className="grid h-full place-items-center text-gray-400">지도 불러오는 중…</div>,
});

// nearby: 지역 대신 내 위치 기준으로 찾기
type Filters = Omit<SearchParams, "near"> & { nearby?: boolean };

const FALLBACK_FILTERS: Filters = { category: "parking", sido: "서울특별시" };
const NEAR = "__near";

const EXAMPLES = ["주차장", "회의실", "축구할 수 있는 곳", "텐트 빌릴 곳", "부산 강당"];

export default function Explorer({
  initialQuery,
  initialCategory,
}: {
  initialQuery?: string;
  initialCategory?: Category;
}) {
  const [text, setText] = useState("");
  const [mobileView, setMobileView] = useState<"list" | "map">("list");
  const [parsed, setParsed] = useState<ParsedQuery | null>(null);
  const [filters, setFilters] = useState<Filters>({ nearby: true });
  const [items, setItems] = useState<Resource[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Resource | null>(null);
  const [relaxed, setRelaxed] = useState<string | null>(null);
  const [counts, setCounts] = useState<Awaited<ReturnType<typeof countBySource>> | null>(null);
  const [user, setUser] = useState<UserLocation | null>(null);
  const [locating, setLocating] = useState(true);
  const [radiusKm, setRadiusKm] = useState<number | null>(null);

  const run = useCallback(async (f: Filters, loc: UserLocation | null, queryText?: string) => {
    setLoading(true);
    setError(null);
    setSelected(null);
    setRelaxed(null);
    try {
      const { nearby, ...params } = f;
      const search = async (p: SearchParams) => {
        if (nearby && loc) return searchNearbyExpanding(p, loc.lat, loc.lng);
        return { ...(await searchResources(p)), radiusKm: null };
      };

      let result = await search(params);
      if (queryText) logSearch({ query: queryText, category: params.category, sido: params.sido, result_count: result.total });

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
    } catch (e) {
      setError(e instanceof Error ? e.message : "검색 중 오류가 발생했습니다.");
    } finally {
      setLoading(false);
    }
  }, []);

  const locate = useCallback(
    (category?: Category) => {
      setLocating(true);
      locateUser().then((loc) => {
        setLocating(false);
        setUser(loc);
        const next: Filters = loc ? { nearby: true, category } : FALLBACK_FILTERS;
        setFilters(next);
        run(next, loc);
      });
    },
    [run],
  );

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

  // 접속하면 위치 권한을 요청하고 내 주변 자원을 보여 준다 (홈에서 넘어온 검색어·분류가 있으면 그것으로)
  // 페이지를 다시 열 때(뒤로가기 등)는 effect가 다시 실행되므로, 같은 요청이면 건너뛰어 화면 상태를 유지한다
  const handledRef = useRef<string | null>(null);
  const locationRef = useRef<Promise<UserLocation | null> | null>(null);
  useEffect(() => {
    const key = `${initialQuery ?? ""}|${initialCategory ?? ""}`;
    if (handledRef.current === key) return;
    handledRef.current = key;

    countBySource().then(setCounts).catch(() => {});
    locationRef.current ??= locateUser(); // 위치는 한 번만 요청
    locationRef.current.then((loc) => {
      setLocating(false);
      setUser(loc);
      if (initialQuery) return submit(initialQuery, loc);
      const next: Filters = loc
        ? { nearby: true, category: initialCategory }
        : { ...FALLBACK_FILTERS, category: initialCategory ?? FALLBACK_FILTERS.category };
      setFilters(next);
      run(next, loc);
    });
  }, [run, submit, initialQuery, initialCategory]);

  const updateFilter = (patch: Partial<Filters>) => {
    const next = { ...filters, ...patch };
    setFilters(next);
    setParsed(null);
    run(next, user);
  };

  const regionValue = filters.nearby && user ? NEAR : (filters.sido ?? "");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* 검색 영역 */}
      <section className="border-b border-gray-200 bg-white px-4 py-3 md:px-6 md:py-4">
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

        <LocationNotice locating={locating} user={user} onRetry={() => locate(filters.category)} />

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

        {/* 필터 */}
        <div className="mx-auto mt-3 flex max-w-5xl items-center gap-2 overflow-x-auto pb-1 sm:flex-wrap sm:justify-center sm:overflow-visible">
          <button onClick={() => updateFilter({ category: undefined })} className={chip(!filters.category)}>
            전체
          </button>
          {CATEGORIES.filter((c) => c.value !== "other").map((c) => (
            <button
              key={c.value}
              onClick={() => updateFilter({ category: c.value as Category })}
              className={chip(filters.category === c.value)}
            >
              <span className="mr-1 inline-block h-2 w-2 rounded-full" style={{ background: c.color }} />
              {c.label}
            </button>
          ))}
          <select
            value={regionValue}
            onChange={(e) => {
              const v = e.target.value;
              if (v === NEAR) updateFilter({ nearby: true, sido: undefined, sigungu: undefined });
              else updateFilter({ nearby: false, sido: v || undefined, sigungu: undefined });
            }}
            className="shrink-0 rounded-full border border-gray-500 bg-white px-3 py-1.5 text-sm"
          >
            {user && <option value={NEAR}>📍 내 주변</option>}
            <option value="">전국</option>
            {SIDO_LIST.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <select
            value={filters.source ?? ""}
            onChange={(e) => updateFilter({ source: (e.target.value || undefined) as SearchParams["source"] })}
            className="shrink-0 rounded-full border border-gray-500 bg-white px-3 py-1.5 text-sm"
          >
            <option value="">전체 출처</option>
            <option value="eshare">공유누리</option>
            <option value="opendata">공공데이터</option>
            <option value="private">민간</option>
          </select>
        </div>
      </section>

      {/* 결과: 넓은 화면은 목록+지도 나란히, 휴대폰은 목록 기본 + 지도 전환 */}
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
          <div className="flex items-center justify-between px-4 py-3 text-sm text-gray-600">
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
            {counts && (
              <span className="hidden text-xs text-gray-400 sm:inline">
                공유누리 {counts.eshare.toLocaleString()} · 공공데이터 {counts.opendata.toLocaleString()} · 민간{" "}
                {counts.private.toLocaleString()}
              </span>
            )}
          </div>
          <ul className="flex-1 space-y-3 overflow-y-auto px-4 pb-6">
            {error && <li className="rounded-lg bg-danger-50 p-4 text-sm text-danger-700">{error}</li>}
            {relaxed && !loading && <li className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">{relaxed}</li>}
            {!loading && !error && items.length === 0 && (
              <li className="rounded-xl border border-dashed border-gray-300 p-6 text-center text-sm text-gray-500">
                조건에 맞는 자원이 없습니다.
                <br />
                지역을 넓히거나 분류를 바꿔 보세요.
              </li>
            )}
            {items.map((r) => (
              <ResourceCard
                key={r.id}
                resource={r}
                selected={selected?.id === r.id}
                onSelect={() => setSelected(selected?.id === r.id ? null : r)}
              />
            ))}
          </ul>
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
            radiusKm={filters.nearby ? radiusKm : null}
          />
        </div>
      </section>
    </div>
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
  else message = "위치를 확인하지 못해 서울 주차장을 기본으로 보여 드려요.";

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
