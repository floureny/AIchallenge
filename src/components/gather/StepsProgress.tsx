import { REGISTER_STEPS } from "@/lib/gather";

// 등록 절차 진행 표시: 신청 → 접수 → 검수 → 승인 → 등록·표출
export default function StepsProgress({ current }: { current: number }) {
  const last = REGISTER_STEPS.length - 1;
  return (
    <ol className="grid grid-cols-5 gap-1">
      {REGISTER_STEPS.map((step, i) => {
        const passed = i < current || current === last;
        return (
          <li key={step.label} aria-current={i === current ? "step" : undefined} className="text-center">
            <span className={`mx-auto grid h-8 w-8 place-items-center rounded-full text-sm font-bold ${i <= current ? "bg-primary-500 text-white" : "bg-gray-200 text-gray-600"}`}>
              {passed ? "✓" : i + 1}
            </span>
            <span className={`mt-1 block text-xs ${i <= current ? "font-semibold text-gray-900" : "text-gray-600"}`}>{step.label}</span>
          </li>
        );
      })}
    </ol>
  );
}
