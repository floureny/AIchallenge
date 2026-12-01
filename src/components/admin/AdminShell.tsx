"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { inboxHref, MID_OPERATIONS } from "@/lib/admin/gather";
import { TAXONOMY } from "@/lib/taxonomy";

// 모음터: 주민 화면과 같은 분류 체계 (중분류 공간·물품·교육·강좌 → 소분류)
//   접수는 한 접수함을 분류로 걸러 보고, 대여 운영이 있는 물품은 접수·현황판·대여 관리·리포트로 나눈다 (모든 물품 소분류 공통)
type NavItem = { href: string; label: string; icon: string; group?: string; depth?: number; heading?: boolean };

const GATHER_NAV: NavItem[] = [
  { href: "/admin/gather", label: "접수함 (전체)", icon: "📥", group: "모음터" },
  ...TAXONOMY.flatMap((g): NavItem[] => {
    const ops = MID_OPERATIONS[g.key];
    // 운영 화면이 있는 중분류(물품)는 제목 아래에 접수·현황판·대여 관리·리포트
    return ops
      ? [
          { href: `#${g.key}`, label: g.label, icon: g.icon, depth: 1, heading: true },
          { href: inboxHref(g.key), label: `${g.label} 접수`, icon: "📥", depth: 2 },
          ...ops.map((o) => ({ href: o.href, label: o.label, icon: o.icon, depth: 2 })),
        ]
      : [{ href: inboxHref(g.key), label: `${g.label} 접수`, icon: g.icon, depth: 1 }];
  }),
];

const NAV: NavItem[] = [
  { href: "/admin", label: "대시보드", icon: "🏠" },
  ...GATHER_NAV,
  { href: "/admin/resources", label: "자원·갱신 관리", icon: "🗂️", group: "나눔터 자원 운영" },
  { href: "/admin/excel", label: "엑셀 가져오기·내보내기", icon: "📊" },
  { href: "/admin/reports", label: "검색 수요 리포트", icon: "🔎" },
  { href: "/admin/quality", label: "데이터 품질", icon: "✅" },
  { href: "/admin/links", label: "링크 점검", icon: "🔗" },
  { href: "/admin/duplicates", label: "중복 병합", icon: "🧩" },
  { href: "/admin/sync", label: "동기화 상태", icon: "🔄" },
  { href: "/admin/openapi", label: "Open API 인증키", icon: "🔑" },
];

const INDENT = ["", "lg:pl-6", "lg:pl-10"];

function NavLinks({ pathname, search }: { pathname: string | null; search: string }) {
  const here = new URLSearchParams(search);
  const active = (n: NavItem) => {
    if (pathname === null) return false;
    const [path, q] = n.href.split("?");
    if (path === "/admin/gather") {
      // 접수함은 분류(mid·sub)까지 같아야 강조. 접수 상세(/admin/gather/종류/번호)는 '접수함 (전체)'
      if (pathname.startsWith("/admin/gather/")) return n.href === "/admin/gather";
      if (pathname !== "/admin/gather") return false;
      const want = new URLSearchParams(q ?? "");
      return (want.get("mid") ?? "") === (here.get("mid") ?? "") && (want.get("sub") ?? "") === (here.get("sub") ?? "");
    }
    if (path === "/admin") return pathname === "/admin";
    // 더 긴 주소가 맞으면 그쪽만 강조 (/admin/baby 와 /admin/baby/rentals)
    return pathname === path || (pathname.startsWith(`${path}/`) && !NAV.some((m) => m.href !== path && m.href.startsWith(path) && pathname.startsWith(m.href)));
  };
  return (
    <nav aria-label="관리자 메뉴" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {NAV.flatMap((n) => [
        n.heading ? (
          <p key={n.href} className={`hidden items-center gap-2 px-3 pb-0.5 pt-2 text-sm font-semibold text-gray-800 lg:flex ${INDENT[n.depth ?? 0] ?? ""}`}>
            <span aria-hidden className="text-gray-300">└</span>
            <span aria-hidden>{n.icon}</span>
            {n.label}
          </p>
        ) : null,
        n.heading ? null : n.group ? (
          <p key={`g-${n.group}`} className="hidden px-3 pb-0.5 pt-3 text-[11px] font-semibold text-gray-500 lg:block">
            {n.group}
          </p>
        ) : null,
        n.heading ? null : (
        <Link
          key={n.href}
          href={n.href}
          aria-current={active(n) ? "page" : undefined}
          className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm ${INDENT[n.depth ?? 0] ?? ""} ${
            active(n) ? "bg-primary-50 font-semibold text-primary-700" : n.depth ? "text-gray-600 hover:bg-gray-100" : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          {n.depth ? (
            <span aria-hidden className="hidden text-gray-300 lg:inline">
              └
            </span>
          ) : null}
          <span aria-hidden>{n.icon}</span>
          {n.label}
        </Link>
        ),
      ])}
    </nav>
  );
}

function ActiveNav() {
  return <NavLinks pathname={usePathname()} search={useSearchParams().toString()} />;
}

// 관리자 화면 틀: 로그인 확인 → 왼쪽 메뉴 + 본문
export default function AdminShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [session, setSession] = useState<{ mock: boolean } | null>(null);

  useEffect(() => {
    fetch("/api/admin/session")
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((s) => setSession({ mock: Boolean(s.mock) }))
      .catch(() => router.replace(`/admin/login?next=${encodeURIComponent(window.location.pathname)}`));
  }, [router]);

  if (!session) return <main className="flex-1 bg-gray-50 py-20 text-center text-sm text-gray-400">로그인 확인 중…</main>;

  return (
    <main className="flex-1 bg-gray-50">
      {session.mock && (
        <p className="bg-amber-100 px-4 py-1.5 text-center text-xs text-amber-900">
          <strong>예시 데이터 모드</strong> · 화면 검수용 가짜 데이터예요. 여기서 바꾼 내용은 실제 DB에 저장되지 않고, 개발 서버를 다시 켜면 처음 상태로 돌아가요.
        </p>
      )}
      <div className="mx-auto grid max-w-7xl gap-4 px-4 py-4 md:px-6 lg:grid-cols-[220px_1fr] lg:gap-6 lg:py-6">
        <aside className="lg:sticky lg:top-24 lg:self-start">
          <div className="mb-2 hidden items-center justify-between px-3 lg:flex">
            <span className="text-xs font-semibold text-gray-500">서로서로 관리자</span>
          </div>
          <Suspense fallback={<NavLinks pathname={null} search="" />}>
            <ActiveNav />
          </Suspense>
          <button
            onClick={async () => {
              await fetch("/api/admin/logout", { method: "POST" });
              router.replace("/admin/login");
            }}
            className="mt-2 hidden w-full rounded-lg px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-100 lg:block"
          >
            ↩ 로그아웃
          </button>
        </aside>
        <div className="min-w-0">{children}</div>
      </div>
    </main>
  );
}
