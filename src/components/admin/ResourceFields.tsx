"use client";

import { useState } from "react";
import { adminCall } from "@/lib/admin/client";
import { CATEGORIES, SIDO_LIST } from "@/lib/categories";
import { parseRegion } from "@/lib/region";
import type { Category } from "@/lib/types";
import { Field, inputCls } from "../ui";
import { smallBtn } from "./ui";

export type ResourceDraft = {
  category: Category;
  name: string;
  address: string;
  address_detail: string;
  sido: string;
  sigungu: string;
  lat: string;
  lng: string;
  provider: string;
  contact: string;
  open_hours: string;
  fee: string;
  target: string;
  apply_method: string;
  booking_url: string;
  capacity: string;
  description: string;
  image_url?: string;
  class_name?: string;
};

// 자원 입력 칸 묶음 (신청 등록·자원 수정 공통). 품질 점수에 들어가는 항목에는 ★ 표시
export default function ResourceFields({ value: v, onChange, withImage }: { value: ResourceDraft; onChange: (d: ResourceDraft) => void; withImage?: boolean }) {
  const [coordNote, setCoordNote] = useState<string | null>(null);
  const set = (k: keyof ResourceDraft) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => onChange({ ...v, [k]: e.target.value });

  const guessCoords = async () => {
    setCoordNote("찾는 중…");
    try {
      const [hit] = await adminCall<{ lat: number; lng: number; matched: string }[]>("admin_guess_coords", { p_address: v.address });
      if (!hit) return setCoordNote("같은 주소에 좌표가 있는 자원을 찾지 못했어요. 지도 서비스에서 확인해 직접 입력해 주세요.");
      onChange({ ...v, lat: hit.lat.toFixed(6), lng: hit.lng.toFixed(6) });
      setCoordNote(`'${hit.matched}'의 좌표를 가져왔어요.`);
    } catch (e) {
      setCoordNote((e as Error).message);
    }
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-gray-500">★ 표시는 데이터 품질 점수에 들어가는 항목이에요.</p>
      <div className="grid gap-3 sm:grid-cols-[10rem_1fr]">
        <Field label="분류" required>
          <select value={v.category} onChange={set("category")} className={inputCls}>
            {CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>
                {c.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="자원 이름" required>
          <input required value={v.name} onChange={set("name")} className={inputCls} />
        </Field>
      </div>
      <Field label="주소 ★">
        <div className="flex gap-2">
          <input value={v.address} onChange={set("address")} className={inputCls} placeholder="도로명주소" />
          <button
            type="button"
            onClick={() => {
              const r = parseRegion(v.address);
              onChange({ ...v, sido: r.sido ?? v.sido, sigungu: r.sigungu ?? v.sigungu });
            }}
            className={`${smallBtn} shrink-0`}
          >
            지역 채우기
          </button>
        </div>
      </Field>
      <div className="grid gap-3 sm:grid-cols-3">
        <Field label="상세 위치">
          <input value={v.address_detail} onChange={set("address_detail")} className={inputCls} />
        </Field>
        <Field label="시·도">
          <select value={v.sido} onChange={set("sido")} className={inputCls}>
            <option value="">선택</option>
            {SIDO_LIST.map((s) => (
              <option key={s}>{s}</option>
            ))}
          </select>
        </Field>
        <Field label="시·군·구">
          <input value={v.sigungu} onChange={set("sigungu")} className={inputCls} />
        </Field>
      </div>
      <div className="grid items-end gap-3 sm:grid-cols-[1fr_1fr_auto]">
        <Field label="위도 ★">
          <input inputMode="decimal" value={v.lat} onChange={set("lat")} placeholder="37.5xxxx" className={inputCls} />
        </Field>
        <Field label="경도 ★">
          <input inputMode="decimal" value={v.lng} onChange={set("lng")} placeholder="127.0xxxx" className={inputCls} />
        </Field>
        <button type="button" onClick={guessCoords} disabled={!v.address} className={`${smallBtn} mb-0.5`}>
          주소로 좌표 찾기
        </button>
      </div>
      {coordNote && <p className="text-xs text-gray-600">{coordNote}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="운영기관 ★">
          <input value={v.provider} onChange={set("provider")} className={inputCls} />
        </Field>
        <Field label="연락처 ★">
          <input value={v.contact} onChange={set("contact")} className={inputCls} />
        </Field>
        <Field label="운영 시간 ★">
          <input value={v.open_hours} onChange={set("open_hours")} placeholder="평일 09:00~18:00" className={inputCls} />
        </Field>
        <Field label="요금 ★">
          <input value={v.fee} onChange={set("fee")} placeholder="무료, 1시간 1,000원" className={inputCls} />
        </Field>
        <Field label="이용 대상 ★">
          <input value={v.target} onChange={set("target")} className={inputCls} />
        </Field>
        <Field label={v.category === "parking" ? "주차면수" : "수량"}>
          <input inputMode="numeric" value={v.capacity} onChange={(e) => onChange({ ...v, capacity: e.target.value.replace(/[^0-9]/g, "") })} className={inputCls} />
        </Field>
      </div>
      <Field label="예약·신청 주소 ★" hint="예약 주소나 신청 방법 중 하나가 있으면 '신청방법' 항목이 채워져요.">
        <input type="url" value={v.booking_url} onChange={set("booking_url")} placeholder="https://" className={inputCls} />
      </Field>
      <Field label="신청 방법">
        <input value={v.apply_method} onChange={set("apply_method")} placeholder="전화 예약, 방문 신청" className={inputCls} />
      </Field>
      {withImage && (
        <Field label="사진 주소 ★">
          <input type="url" value={v.image_url ?? ""} onChange={set("image_url")} placeholder="https://" className={inputCls} />
        </Field>
      )}
      <Field label="설명 ★">
        <textarea value={v.description} onChange={set("description")} rows={3} maxLength={5000} className={inputCls} />
      </Field>
    </div>
  );
}
