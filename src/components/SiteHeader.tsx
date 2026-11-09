"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense } from "react";
import { TRADE_ENABLED } from "@/lib/features";

const NAV = [
  { href: "/", label: "홈" },
  { href: "/share", label: "나눔터", hint: "공유자원 찾기" },
  { href: "/gather", label: "모음터", hint: "기부·자원 등록" },
  { href: "/search", label: "통합검색", hint: "키워드로 한 번에" },
  ...(TRADE_ENABLED ? [{ href: "/trade", label: "바꿈터", hint: "나눔·교환" }] : []),
];

// 현재 메뉴 강조는 주소를 읽어야 해서 Suspense 안에서만 그린다 (정적 셸에는 강조 없이)
function ActiveNavLinks() {
  return <NavLinks pathname={usePathname()} />;
}

function NavLinks({ pathname }: { pathname: string | null }) {
  const isActive = (href: string) =>
    pathname !== null && (href === "/" ? pathname === "/" : pathname.startsWith(href));

  return (
    <nav aria-label="주 메뉴" className="flex h-full">
      {NAV.map((n) => (
        <Link
          key={n.href}
          href={n.href}
          aria-current={isActive(n.href) ? "page" : undefined}
          className={`flex h-full items-center border-b-[3px] px-3 text-[15px] font-bold transition md:px-5 ${
            isActive(n.href)
              ? "border-primary-500 text-primary-600"
              : "border-transparent text-gray-800 hover:text-primary-600"
          }`}
        >
          {n.label}
          {n.hint && <span className="ml-1.5 hidden text-xs font-normal text-gray-500 lg:inline">{n.hint}</span>}
        </Link>
      ))}
    </nav>
  );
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
      <div className="flex h-14 items-center justify-between border-b border-gray-200 px-4 md:px-6">
        <Link href="/" className="flex items-center gap-2">
          <span aria-hidden className="grid h-8 w-8 place-items-center rounded-lg bg-primary-500 text-sm font-bold text-white">
            서
          </span>
          <span className="text-xl font-bold text-gray-900">서로서로</span>
          <span className="hidden text-sm text-gray-500 lg:inline">지역 공유자원 통합 AI 검색</span>
        </Link>
        <Suspense fallback={<NavLinks pathname={null} />}>
          <ActiveNavLinks />
        </Suspense>
      </div>
    </header>
  );
}
