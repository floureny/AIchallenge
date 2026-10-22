"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { SIDO_LIST } from "@/lib/categories";
import { timeAgo } from "@/lib/format";
import { photoUrl } from "@/lib/photos";
import {
  kindOf,
  listTradePosts,
  TRADE_CATEGORIES,
  TRADE_KINDS,
  TRADE_PAGE_SIZE,
  TRADE_STATUS,
  tradeCategoryOf,
  type TradeCategory,
  type TradeKind,
  type TradeListItem,
} from "@/lib/trade";
import { inputCls, PageHeader, Pagination, primaryBtn } from "../ui";

// 바꿈터: 이웃끼리 물건을 나누고 바꾸는 게시판
export default function TradeBoard() {
  const [kind, setKind] = useState<TradeKind | undefined>();
  const [category, setCategory] = useState<TradeCategory | undefined>();
  const [sido, setSido] = useState<string | undefined>();
  const [openOnly, setOpenOnly] = useState(false);
  const [q, setQ] = useState("");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{ items: TradeListItem[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    listTradePosts({ kind, category, sido, q: query, openOnly, page })
      .then((d) => alive && (setData(d), setError(null)))
      .catch((e) => alive && setError(e.message));
    return () => {
      alive = false;
    };
  }, [kind, category, sido, query, openOnly, page]);

  const reset = <T,>(setter: (v: T) => void) => (v: T) => {
    setter(v);
    setPage(1);
  };

  return (
    <main className="flex-1 bg-gray-50">
      <PageHeader
        title="바꿈터"
        badge="나눔·교환"
        desc="다 쓴 유아용품, 작아진 교복, 다 읽은 책. 버리기 전에 이웃과 나누고 바꿔요. 돈은 오가지 않아요."
        action={
          <Link href="/trade/new" className={`${primaryBtn} px-5 py-3 text-base`}>
            ✏️ 글쓰기
          </Link>
        }
      >
        <div role="tablist" className="mt-5 flex gap-2 overflow-x-auto">
          {[{ value: undefined, label: "전체", desc: "" }, ...TRADE_KINDS].map((k) => (
            <button
              key={k.label}
              role="tab"
              aria-selected={kind === k.value}
              onClick={() => reset(setKind)(k.value)}
              className={`shrink-0 rounded-xl border px-4 py-2 text-left ${
                kind === k.value ? "border-primary-500 bg-primary-50 text-primary-800" : "border-gray-300 bg-white text-gray-700 hover:bg-gray-50"
              }`}
            >
              <span className="block text-sm font-bold">{k.label}</span>
              {k.desc && <span className="hidden text-xs text-gray-500 sm:block">{k.desc}</span>}
            </button>
          ))}
        </div>
      </PageHeader>

      <div className="mx-auto max-w-6xl px-4 py-6 md:px-6">
        {/* 필터 */}
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={category ?? ""}
            onChange={(e) => reset(setCategory)((e.target.value || undefined) as TradeCategory | undefined)}
            aria-label="물품 분류"
            className={`${inputCls} w-auto`}
          >
            <option value="">모든 분류</option>
            {TRADE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.icon} {c.label}
              </option>
            ))}
          </select>
          <select
            value={sido ?? ""}
            onChange={(e) => reset(setSido)(e.target.value || undefined)}
            aria-label="지역"
            className={`${inputCls} w-auto`}
          >
            <option value="">전국</option>
            {SIDO_LIST.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
          <label className="flex items-center gap-1.5 rounded-lg px-2 text-sm text-gray-700">
            <input type="checkbox" checked={openOnly} onChange={(e) => reset(setOpenOnly)(e.target.checked)} />
            거래가능만
          </label>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              reset(setQuery)(q);
            }}
            className="ml-auto flex w-full gap-2 sm:w-auto"
          >
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="물건 이름, 동네" className={`${inputCls} sm:w-56`} />
            <button className="shrink-0 rounded-lg bg-gray-800 px-3 text-sm text-white hover:bg-gray-900">검색</button>
          </form>
        </div>

        <p className="mt-4 text-sm text-gray-600">
          총 <b className="text-gray-900">{(data?.total ?? 0).toLocaleString()}</b>건
        </p>
        {error && <p className="mt-3 rounded-lg bg-danger-50 p-3 text-sm text-danger-700">목록을 불러오지 못했어요: {error}</p>}

        <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
          {data?.items.map((p) => (
            <li key={p.id}>
              <TradeCard post={p} />
            </li>
          ))}
        </ul>

        {data && data.items.length === 0 && (
          <div className="rounded-2xl border border-dashed border-gray-300 bg-white py-14 text-center text-sm text-gray-500">
            {query || kind || category || sido ? "조건에 맞는 글이 없어요." : "아직 올라온 글이 없어요."}
            <br />
            <Link href="/trade/new" className="mt-3 inline-block font-semibold text-primary-600 hover:underline">
              첫 글 쓰기 →
            </Link>
          </div>
        )}
        {!data && !error && <p className="py-12 text-center text-sm text-gray-400">불러오는 중…</p>}

        <Pagination page={page} total={data?.total ?? 0} size={TRADE_PAGE_SIZE} onChange={setPage} />
      </div>
    </main>
  );
}

function TradeCard({ post: p }: { post: TradeListItem }) {
  const kind = kindOf(p.kind);
  const cat = tradeCategoryOf(p.category);
  const status = TRADE_STATUS[p.status];
  return (
    <Link
      href={`/trade/${p.id}`}
      className={`group block overflow-hidden rounded-2xl border border-gray-200 bg-white transition hover:shadow-md ${p.status === "done" ? "opacity-60" : ""}`}
    >
      <div className="relative aspect-square bg-gray-100">
        {p.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={photoUrl(p.photo)} alt="" loading="lazy" className="h-full w-full object-cover transition group-hover:scale-[1.02]" />
        ) : (
          <div aria-hidden className="grid h-full place-items-center text-5xl">
            {cat.icon}
          </div>
        )}
        <span className={`absolute left-2 top-2 rounded-md border px-2 py-0.5 text-xs font-bold ${kind.cls}`}>{kind.label}</span>
        {p.status !== "open" && (
          <span className={`absolute right-2 top-2 rounded-md border px-2 py-0.5 text-xs font-semibold ${status.cls}`}>{status.label}</span>
        )}
      </div>
      <div className="p-3">
        <p className="line-clamp-2 text-sm font-semibold text-gray-900">{p.title}</p>
        {p.kind === "exchange" && p.want_item && <p className="mt-0.5 truncate text-xs text-primary-700">⇄ {p.want_item}</p>}
        <p className="mt-1 truncate text-xs text-gray-500">
          {[p.sigungu, p.dong].filter(Boolean).join(" ") || p.sido} · {timeAgo(p.created_at)}
        </p>
        <p className="mt-1 text-xs text-gray-400">
          {cat.label} · 💬 {p.comment_count} · 조회 {p.view_count}
        </p>
      </div>
    </Link>
  );
}
