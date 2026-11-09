"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

// 모음터: 주민 화면의 모음터(개인 물품·육아용품 기부·기관 자원 등록)와 같은 흐름으로 묶는다.
// 접수는 한 접수함에서 분류(육아용품·의류·도서·공구·캠핑·기타·기관)와 단계로 걸러 보고,
// 육아용품은 등록 뒤 '대여'라는 운영이 하나 더 있어 대여 메뉴를 따로 둔다.
const NAV: { href: string; label: string; icon: string; group?: string }[] = [
  { href: "/admin", label: "대시보드", icon: "🏠" },
  { href: "/admin/gather", label: "모음터 접수함", icon: "📥", group: "모음터" },
  { href: "/admin/baby", label: "육아용품 대여 현황판", icon: "👶" },
  { href: "/admin/baby/rentals", label: "육아용품 대여 관리", icon: "🔁" },
  { href: "/admin/baby/report", label: "육아용품 수요·실적 리포트", icon: "📈" },
  { href: "/admin/resources", label: "자원·갱신 관리", icon: "🗂️", group: "나눔터 자원 운영" },
  { href: "/admin/excel", label: "엑셀 가져오기·내보내기", icon: "📊" },
  { href: "/admin/reports", label: "검색 수요 리포트", icon: "🔎" },
  { href: "/admin/quality", label: "데이터 품질", icon: "✅" },
  { href: "/admin/links", label: "링크 점검", icon: "🔗" },
  { href: "/admin/duplicates", label: "중복 병합", icon: "🧩" },
  { href: "/admin/sync", label: "동기화 상태", icon: "🔄" },
];

function NavLinks({ pathname }: { pathname: string | null }) {
  // 더 긴 주소가 맞으면 그쪽만 강조 (/admin/baby 와 /admin/baby/rentals)
  const active = (href: string) =>
    pathname !== null &&
    (href === "/admin" ? pathname === "/admin" : pathname === href || (pathname.startsWith(`${href}/`) && !NAV.some((n) => n.href !== href && n.href.startsWith(href) && pathname.startsWith(n.href))));
  return (
    <nav aria-label="관리자 메뉴" className="flex gap-1 overflow-x-auto lg:flex-col lg:overflow-visible">
      {NAV.flatMap((n) => [
        n.group ? (
          <p key={`g-${n.group}`} className="hidden px-3 pb-0.5 pt-3 text-[11px] font-semibold text-gray-500 lg:block">
            {n.group}
          </p>
        ) : null,
        <Link
          key={n.href}
          href={n.href}
          aria-current={active(n.href) ? "page" : undefined}
          className={`flex shrink-0 items-center gap-2 rounded-lg px-3 py-2 text-sm ${
            active(n.href) ? "bg-primary-50 font-semibold text-primary-700" : "text-gray-700 hover:bg-gray-100"
          }`}
        >
          <span aria-hidden>{n.icon}</span>
          {n.label}
        </Link>,
      ])}
    </nav>
  );
}

function ActiveNav() {
  return <NavLinks pathname={usePathname()} />;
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
          <Suspense fallback={<NavLinks pathname={null} />}>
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
