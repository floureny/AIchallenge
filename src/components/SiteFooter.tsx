import Link from "next/link";

// 아직 만들지 않은 페이지는 미완성 안내(not-found)로 연결된다
const LINKS = [
  { href: "/guide", label: "이용안내" },
  { href: "/privacy", label: "개인정보처리방침", strong: true },
  { href: "/copyright", label: "저작권정책" },
  { href: "/openapi", label: "Open API" },
  { href: "/admin", label: "관리자" },
];

export default function SiteFooter() {
  return (
    <footer className="border-t border-gray-200 bg-gray-50 px-4 py-8 text-sm text-gray-600 md:px-6">
      <div className="mx-auto flex max-w-6xl flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="font-bold text-gray-900">서로서로 · 지역 공유자원 통합 AI 검색 (시제품)</p>
          <p className="mt-1">공유누리 OpenAPI와 공공데이터포털 개방 자료를 활용합니다. 자료마다 출처와 기준일을 표시합니다.</p>
          <p className="mt-1 text-xs text-gray-500">예약·대여·결제는 각 운영 기관의 원래 창구에서 진행됩니다.</p>
        </div>
        <ul className="flex flex-wrap gap-x-4 gap-y-1">
          {LINKS.map((l) => (
            <li key={l.href}>
              <Link href={l.href} className={`hover:underline ${l.strong ? "font-bold text-primary-700" : ""}`}>
                {l.label}
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </footer>
  );
}
