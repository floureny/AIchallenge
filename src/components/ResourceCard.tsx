import { isBabyItem } from "@/lib/baby";
import { applyStatusClass, bookingLabel, categoryOf, SOURCE_LABEL } from "@/lib/categories";
import type { BabyStock } from "@/lib/baby";
import type { WeekSummary } from "@/lib/slots";
import type { Resource } from "@/lib/types";
import ReservationStatus from "./ReservationStatus";
import { goodsSub } from "@/lib/taxonomy";
import { PERSONAL_CATEGORIES } from "@/lib/personal-items";

const formatDate = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("ko-KR") : "-");
const formatDateTime = (iso: string) =>
  new Date(iso).toLocaleString("ko-KR", { month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit" });
const period = (from: string | null, to: string | null, fmt: (s: string) => string) =>
  from || to ? `${from ? fmt(from) : ""} ~ ${to ? fmt(to) : ""}` : null;

export default function ResourceCard({
  resource: r,
  selected,
  onSelect,
  slotSummary,
  babyStock,
}: {
  resource: Resource;
  selected: boolean;
  onSelect: () => void;
  slotSummary?: WeekSummary | null; // 목록이 한꺼번에 불러온 예약 현황 (undefined: 불러오는 중)
  babyStock?: BabyStock | null; // 육아용품 대여 현황
}) {
  const cat = categoryOf(r.category);
  // 물품은 소분류까지 (검색 결과에 sub가 오면 그것, 아니면 같은 규칙으로 판정)
  const subLabel = r.category === "goods" ? PERSONAL_CATEGORIES.find((c) => c.code === (r.sub ?? goodsSub(r)))?.label : null;
  const details = [
    ["분류", r.class_name],
    ["운영", r.provider],
    [r.category === "parking" ? "주차면수" : "수량", r.capacity ? `${r.capacity}${r.category === "parking" ? "면" : "개"}` : null],
    ["접수 기간", period(r.apply_start_at, r.apply_end_at, formatDateTime)],
    ["이용 기간", period(r.use_start_date, r.use_end_date, formatDate)],
    ["개방 시간", r.open_hours],
    ["요금", r.fee],
    ["이용 대상", r.target],
    ["신청 방법", r.apply_method],
    ["연락처", r.contact],
  ].filter(([, v]) => v);

  return (
    <li
      id={`card-${r.id}`}
      onClick={onSelect}
      className={`cursor-pointer rounded-xl border bg-white p-4 transition hover:shadow-md ${
        selected ? "border-primary-500 ring-2 ring-primary-200" : "border-gray-200"
      }`}
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1 rounded-full border border-gray-200 px-2 py-0.5 font-medium text-gray-700">
          <span className="h-2 w-2 rounded-full" style={{ background: cat.color }} />
          {cat.label}
          {subLabel && <span className="text-gray-500">· {subLabel}</span>}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 font-medium ${
            r.source === "private"
              ? "bg-amber-100 text-amber-800"
              : r.source === "opendata"
                ? "bg-secondary-100 text-secondary-800"
                : r.source === "seoul"
                  ? "bg-primary-50 text-primary-700"
                  : "bg-gray-100 text-gray-600"
          }`}
        >
          {SOURCE_LABEL[r.source]}
        </span>
        {r.apply_status && (
          <span className={`rounded-full px-2 py-0.5 font-semibold ${applyStatusClass(r.apply_status)}`}>{r.apply_status}</span>
        )}
        {r.is_free && <span className="rounded-full bg-gray-100 px-2 py-0.5 text-gray-600">무료</span>}
        {!r.lat && <span className="text-gray-400">위치 정보 없음</span>}
        {r.distance_km != null && (
          <span className="ml-auto font-medium text-primary-700">
            {r.distance_km < 1 ? `${Math.round(r.distance_km * 1000)}m` : `${r.distance_km.toFixed(1)}km`}
          </span>
        )}
      </div>

      <h3 className="mt-2 font-semibold text-gray-900">{r.name}</h3>
      <p className="mt-1 text-sm text-gray-600">
        {r.address}
        {r.address_detail && <span className="text-gray-400"> · {r.address_detail}</span>}
      </p>

      {/* 모든 카드에 같은 자리: 서울시 체육시설은 시간대, 나머지는 '실시간 현황 미제공' */}
      <ReservationStatus resource={r} summary={slotSummary} babyStock={babyStock} compact={!selected} external />

      {selected && (
        <div className="mt-3 space-y-2 border-t border-gray-100 pt-3 text-sm">
          {r.image_url && (
            // 공유누리·서울시 이미지는 외부 주소라 next/image 대신 img 사용
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={r.image_url}
              alt=""
              className="h-36 w-full rounded-lg bg-gray-100 object-cover"
              onError={(e) => (e.currentTarget.style.display = "none")}
            />
          )}
          {details.length > 0 && (
            <dl className="grid grid-cols-[5rem_1fr] gap-y-1">
              {details.map(([k, v]) => (
                <div key={k} className="contents">
                  <dt className="text-gray-500">{k}</dt>
                  <dd className="text-gray-800">{v}</dd>
                </div>
              ))}
            </dl>
          )}
          {/* 상세 설명(description)은 정돈되지 않은 원문이 많아 화면에는 보이지 않고, AI 검색만 읽는다 */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <span className="text-xs text-gray-400">
              {r.data_source ? `출처 ${r.data_source}` : `출처 ${SOURCE_LABEL[r.source]}`}
              {" · "}
              {r.data_date ? `자료 기준 ${formatDate(r.data_date)}` : `갱신 ${formatDate(r.synced_at ?? r.updated_at)}`}
            </span>
            {/* 모음터 대여 물품은 대여 현황 칸의 [대여 신청] 버튼 하나만 둔다 */}
            {r.booking_url && !isBabyItem(r) && (
              <a
                href={r.booking_url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="shrink-0 rounded-lg bg-primary-500 px-3 py-1.5 text-sm font-medium text-white hover:bg-primary-600"
              >
                {bookingLabel(r.source)} →
              </a>
            )}
          </div>
        </div>
      )}
    </li>
  );
}
