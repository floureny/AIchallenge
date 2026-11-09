import Link from "next/link";
import { Breadcrumb } from "@/components/ui";

const CHOICES = [
  {
    href: "/gather/new/personal",
    icon: "🙋",
    title: "개인",
    desc: "쓰지 않는 육아용품, 의류, 도서, 공구·생활용품, 캠핑·레저 용품을 등록해요.",
  },
  {
    href: "/gather/new/org",
    icon: "🏢",
    title: "기관·단체",
    desc: "아파트·교회·상가·학교·기관의 주차장, 공간, 물품을 등록해요.",
  },
];

// 모음터 등록의 첫 단계: 누가 등록하는지 고른다
export default function GatherNewPage() {
  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <div className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/gather", label: "모음터" }, { label: "등록 신청" }]} />
        <h1 className="mt-4 text-xl font-bold text-gray-900 md:text-2xl">누가 등록하시나요?</h1>
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          {CHOICES.map((c) => (
            <Link key={c.href} href={c.href} className="group flex flex-col rounded-2xl border-2 border-gray-200 bg-white p-6 transition hover:border-primary-500">
              <span aria-hidden className="text-3xl">{c.icon}</span>
              <span className="mt-3 text-lg font-bold text-gray-900">{c.title}</span>
              <span className="mt-1 flex-1 text-sm text-gray-600">{c.desc}</span>
              <span className="mt-4 font-semibold text-primary-700 group-hover:underline">선택하기 →</span>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
