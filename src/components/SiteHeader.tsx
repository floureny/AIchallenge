"use client";

// 상단 메뉴: 대분류(기능) → 중분류(자원 유형) → 소분류 3단
//   나눔터(찾기·빌리기) · 모음터(나누기·등록)는 같은 중분류(공간·물품·교육·강좌)와 소분류를 쓴다 (lib/taxonomy)
//   넓은 화면: 대분류에 마우스를 올리거나 누르면 펼침 메뉴 / 좁은 화면: ☰ 메뉴 안에서 펼침
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { TRADE_ENABLED } from "@/lib/features";
import { gatherHref, shareHref, TAXONOMY } from "@/lib/taxonomy";

type Leaf = { label: string; href: string; icon?: string };
type Column = { label: string; icon: string; desc?: string; href: string; items: Leaf[] };
type Menu = { key: string; label: string; desc: string; href: string; match: string[]; columns: Column[]; links?: Leaf[] };

const MENUS: Menu[] = [
  {
    key: "share",
    label: "나눔터",
    desc: "찾기·빌리기",
    href: "/share",
    match: ["/share"],
    columns: TAXONOMY.map((g) => ({
      label: g.label,
      icon: g.icon,
      desc: g.share,
      href: shareHref(g),
      items: g.items.map((i) => ({ label: i.label, icon: i.icon, href: shareHref(g, i) })),
    })),
    links: [
      { label: "지도로 찾기", icon: "🗺️", href: "/share/map" },
      { label: "대여 신청 조회", icon: "🔎", href: "/share/rent" },
    ],
  },
  {
    key: "gather",
    label: "모음터",
    desc: "나누기·등록",
    href: "/gather",
    match: ["/gather"],
    columns: TAXONOMY.map((g) => ({
      label: g.label,
      icon: g.icon,
      desc: `${g.gather} (${g.who})`,
      href: gatherHref(g),
      items: g.items.map((i) => ({ label: i.label, icon: i.icon, href: gatherHref(g, i) })),
    })),
    links: [
      { label: "진행 절차", icon: "🧭", href: "/gather#steps" },
      { label: "맡기는 곳", icon: "📍", href: "/gather#depots" },
      { label: "받지 않는 물품", icon: "⚠️", href: "/gather#rules" },
    ],
  },
  {
    key: "my",
    label: "내 신청·이용",
    desc: "조회",
    href: "/my",
    match: ["/my", "/gather/status"],
    columns: [
      { label: "등록 신청 조회", icon: "📝", desc: "모음터에 신청한 물품·공간의 진행 상황", href: "/gather/status", items: [] },
      { label: "대여 신청 조회", icon: "🔎", desc: "나눔터에서 신청한 대여의 수령·반납 일정", href: "/share/rent", items: [] },
    ],
  },
  ...(TRADE_ENABLED ? [{ key: "trade", label: "바꿈터", desc: "나눔·교환", href: "/trade", match: ["/trade"], columns: [] }] : []),
  { key: "search", label: "통합검색", desc: "키워드로 한 번에", href: "/search", match: ["/search"], columns: [] },
];

const isActive = (m: Menu, pathname: string | null) =>
  pathname !== null && m.match.some((p) => pathname === p || pathname.startsWith(`${p}/`)) &&
  // 내 신청·이용(/gather/status)은 모음터와 따로 강조
  !(m.key === "gather" && pathname.startsWith("/gather/status"));

function Panel({ m, onPick }: { m: Menu; onPick: () => void }) {
  return (
    <div className="mx-auto max-w-6xl px-6 py-5">
      <Link href={m.href} onClick={onPick} className="mb-4 inline-flex items-baseline gap-2 text-sm font-semibold text-primary-700 hover:underline">
        {m.label} 첫 화면 <span className="font-normal text-gray-500">{m.desc}</span> →
      </Link>
      <div className={`grid gap-6 ${m.columns.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}>
        {m.columns.map((c) => (
          <div key={c.label}>
            <Link href={c.href} onClick={onPick} className="group block rounded-lg p-2 -m-2 hover:bg-gray-50">
              <span className="flex items-center gap-1.5 text-base font-bold text-gray-900 group-hover:text-primary-700">
                <span aria-hidden>{c.icon}</span>
                {c.label}
                {c.items.length > 0 && <span className="text-xs font-normal text-gray-500">전체 →</span>}
              </span>
              {c.desc && <span className="mt-0.5 block text-xs text-gray-500">{c.desc}</span>}
            </Link>
            {c.items.length > 0 && (
              <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-1">
                {c.items.map((i) => (
                  <li key={i.href}>
                    <Link href={i.href} onClick={onPick} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-gray-700 hover:bg-primary-50 hover:text-primary-700">
                      <span aria-hidden className="text-base">
                        {i.icon}
                      </span>
                      {i.label}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
      {m.links && (
        <div className="mt-4 flex flex-wrap gap-2 border-t border-gray-100 pt-3">
          {m.links.map((l) => (
            <Link key={l.href} href={l.href} onClick={onPick} className="rounded-full bg-gray-100 px-3 py-1 text-sm text-gray-700 hover:bg-gray-200">
              <span aria-hidden>{l.icon}</span> {l.label}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

// 넓은 화면: 대분류 줄 + 펼침 메뉴
function DesktopNav({ pathname }: { pathname: string | null }) {
  const [open, setOpen] = useState<string | null>(null);
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpen(null); // 다른 화면으로 가면 닫는다
  }
  const menu = MENUS.find((m) => m.key === open);

  return (
    <nav aria-label="주 메뉴" className="hidden h-full md:block" onMouseLeave={() => setOpen(null)} onKeyDown={(e) => e.key === "Escape" && setOpen(null)}>
      <ul className="flex h-full">
        {MENUS.map((m) => {
          const active = isActive(m, pathname);
          const hasPanel = m.columns.length > 0;
          const cls = `flex h-full items-center gap-1 border-b-[3px] px-4 text-[15px] font-bold transition lg:px-5 ${
            active || open === m.key ? "border-primary-500 text-primary-600" : "border-transparent text-gray-800 hover:text-primary-600"
          }`;
          return (
            <li key={m.key} className="h-full" onMouseEnter={() => setOpen(hasPanel ? m.key : null)}>
              {hasPanel ? (
                <span className={cls}>
                  <Link href={m.href} aria-current={active ? "page" : undefined} onFocus={() => setOpen(null)} className="flex items-center gap-1">
                    {m.label}
                    <span className="hidden text-xs font-normal text-gray-500 lg:inline">{m.desc}</span>
                  </Link>
                  <button
                    type="button"
                    aria-expanded={open === m.key}
                    aria-label={`${m.label} 하위 메뉴 ${open === m.key ? "닫기" : "열기"}`}
                    onClick={() => setOpen(open === m.key ? null : m.key)}
                    className="rounded px-1 text-[10px] text-gray-400 hover:text-primary-600"
                  >
                    ▾
                  </button>
                </span>
              ) : (
                <Link href={m.href} aria-current={active ? "page" : undefined} className={cls}>
                  {m.label}
                </Link>
              )}
            </li>
          );
        })}
      </ul>
      {menu && (
        <div className="absolute inset-x-0 top-full border-b border-gray-200 bg-white shadow-lg">
          <Panel m={menu} onPick={() => setOpen(null)} />
        </div>
      )}
    </nav>
  );
}

// 좁은 화면: ☰ → 대분류마다 펼쳐 중분류·소분류
function MobileNav({ pathname }: { pathname: string | null }) {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);
  const [prevPath, setPrevPath] = useState(pathname);
  if (prevPath !== pathname) {
    setPrevPath(pathname);
    setOpen(false);
  }

  return (
    <div className="md:hidden">
      <button type="button" aria-expanded={open} aria-label="전체 메뉴" onClick={() => setOpen(!open)} className="rounded-lg px-3 py-2 text-2xl leading-none text-gray-800">
        {open ? "✕" : "☰"}
      </button>
      {open && (
        <nav aria-label="전체 메뉴" className="fixed inset-x-0 bottom-0 top-[5rem] z-[1001] overflow-y-auto bg-white px-4 pb-8">
          {MENUS.map((m) =>
            m.columns.length ? (
              <details key={m.key} open={isActive(m, pathname)} className="border-b border-gray-200 py-1">
                <summary className="flex cursor-pointer items-center justify-between py-3 text-lg font-bold text-gray-900">
                  <span>
                    {m.label} <span className="text-sm font-normal text-gray-500">{m.desc}</span>
                  </span>
                </summary>
                <div className="space-y-4 pb-3">
                  <Link href={m.href} onClick={() => setOpen(false)} className="block rounded-lg bg-primary-50 px-3 py-2 text-sm font-semibold text-primary-800">
                    {m.label} 첫 화면 →
                  </Link>
                  {m.columns.map((c) => (
                    <div key={c.label}>
                      <Link href={c.href} onClick={() => setOpen(false)} className="font-semibold text-gray-900">
                        <span aria-hidden>{c.icon}</span> {c.label}
                      </Link>
                      {c.items.length > 0 && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {c.items.map((i) => (
                            <Link key={i.href} href={i.href} onClick={() => setOpen(false)} className="rounded-full border border-gray-300 px-3 py-1.5 text-sm text-gray-700">
                              {i.icon} {i.label}
                            </Link>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                  {m.links && (
                    <div className="flex flex-wrap gap-2">
                      {m.links.map((l) => (
                        <Link key={l.href} href={l.href} onClick={() => setOpen(false)} className="rounded-full bg-gray-100 px-3 py-1.5 text-sm text-gray-700">
                          {l.icon} {l.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              </details>
            ) : (
              <Link key={m.key} href={m.href} onClick={() => setOpen(false)} className="block border-b border-gray-200 py-4 text-lg font-bold text-gray-900">
                {m.label}
              </Link>
            ),
          )}
        </nav>
      )}
    </div>
  );
}

function Navs({ pathname }: { pathname: string | null }) {
  return (
    <>
      <DesktopNav pathname={pathname} />
      <MobileNav pathname={pathname} />
    </>
  );
}

// 현재 메뉴 강조는 주소를 읽어야 해서 Suspense 안에서만 그린다 (정적 셸에는 강조 없이)
function ActiveNavs() {
  return <Navs pathname={usePathname()} />;
}

export default function SiteHeader() {
  return (
    <header className="sticky top-0 z-[1000] shrink-0 bg-white">
      {/* 시제품 안내 (공식 서비스로 오인하지 않도록) */}
      <div className="truncate bg-secondary-700 px-4 py-1 text-center text-xs leading-4 text-secondary-50 md:px-6">
        <span className="sm:hidden">공공 AI 챌린지 출품용 <strong>시제품</strong> · 일부 준비 중</span>
        <span className="hidden sm:inline">
          이 누리집은 2026 공공 AI 대전환 챌린지 출품용 <strong>시제품</strong>입니다. 일부 기능은 준비 중입니다.
        </span>
      </div>
      <div className="relative flex h-14 items-center justify-between border-b border-gray-200 px-4 md:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-primary-500 text-sm font-bold text-white">
            서
          </span>
          <span className="text-xl font-bold text-gray-900">서로서로</span>
          <span className="hidden text-sm text-gray-500 xl:inline">지역 공유자원 통합 AI 검색</span>
        </Link>
        <Suspense fallback={<Navs pathname={null} />}>
          <ActiveNavs />
        </Suspense>
      </div>
    </header>
  );
}
