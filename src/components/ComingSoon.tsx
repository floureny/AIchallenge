import Link from "next/link";

// 아직 만들지 않았거나 불러오지 못한 화면에 보여 주는 '미완성' 안내
export default function ComingSoon({
  title = "아직 준비 중인 페이지입니다",
  description = "이 화면은 아직 미완성입니다. 시제품 개발이 진행되는 대로 열릴 예정이에요.",
  planned,
  action,
}: {
  title?: string;
  description?: string;
  planned?: string[]; // 예정 기능 목록
  action?: React.ReactNode;
}) {
  return (
    <main className="flex flex-1 items-center justify-center bg-gray-50 px-4 py-16">
      <div className="w-full max-w-lg rounded-2xl border border-gray-200 bg-white p-8 text-center shadow-sm">
        <div aria-hidden className="mx-auto grid h-14 w-14 place-items-center rounded-full bg-primary-50 text-2xl">
          🚧
        </div>
        <p className="mt-4 inline-block rounded-full bg-secondary-50 px-3 py-1 text-xs font-bold text-secondary-700">
          미완성 · 준비 중
        </p>
        <h1 className="mt-3 text-xl font-bold text-gray-900">{title}</h1>
        <p className="mt-2 text-sm text-gray-600">{description}</p>

        {planned && (
          <ul className="mt-5 space-y-1.5 rounded-xl bg-gray-50 p-4 text-left text-sm text-gray-700">
            {planned.map((p) => (
              <li key={p} className="flex gap-2">
                <span aria-hidden className="text-primary-500">○</span>
                {p}
              </li>
            ))}
          </ul>
        )}

        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {action}
          <Link href="/" className="rounded-lg bg-primary-500 px-4 py-2 text-sm font-medium text-white hover:bg-primary-600">
            홈으로
          </Link>
          <Link href="/share" className="rounded-lg border border-gray-300 px-4 py-2 text-sm hover:bg-gray-50">
            나눔터 가기
          </Link>
        </div>
      </div>
    </main>
  );
}
