"use client";

import { useRef, useState } from "react";
import { MAX_PHOTOS, photoUrl, uploadPhoto, type PhotoFolder } from "@/lib/photos";

// 사진 첨부: 선택 즉시 줄여서 업로드하고, 저장 경로 목록을 부모에 알려 준다
export default function PhotoUploader({
  folder,
  value,
  onChange,
}: {
  folder: PhotoFolder;
  value: string[];
  onChange: (paths: string[]) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setError(null);
    const room = MAX_PHOTOS - value.length;
    const picked = Array.from(files).slice(0, room);
    if (files.length > room) setError(`사진은 ${MAX_PHOTOS}장까지 올릴 수 있어요.`);

    setUploading(picked.length);
    const done: string[] = [];
    for (const f of picked) {
      try {
        done.push(await uploadPhoto(f, folder));
      } catch (e) {
        setError(e instanceof Error ? e.message : "사진을 올리지 못했어요.");
      }
      setUploading((n) => n - 1);
    }
    onChange([...value, ...done]);
    if (inputRef.current) inputRef.current.value = "";
  };

  return (
    <div>
      <div className="flex flex-wrap gap-2">
        {value.map((p, i) => (
          <div key={p} className="relative h-24 w-24 overflow-hidden rounded-lg border border-gray-200 bg-gray-50">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={photoUrl(p)} alt={`첨부 사진 ${i + 1}`} className="h-full w-full object-cover" />
            {i === 0 && (
              <span className="absolute left-1 top-1 rounded bg-gray-900/70 px-1.5 text-[10px] text-white">대표</span>
            )}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== p))}
              aria-label={`사진 ${i + 1} 빼기`}
              className="absolute right-1 top-1 grid h-6 w-6 place-items-center rounded-full bg-gray-900/70 text-xs text-white hover:bg-gray-900"
            >
              ✕
            </button>
          </div>
        ))}
        {Array.from({ length: uploading }, (_, i) => (
          <div key={`up-${i}`} className="grid h-24 w-24 animate-pulse place-items-center rounded-lg bg-gray-100 text-xs text-gray-500">
            올리는 중…
          </div>
        ))}
        {value.length + uploading < MAX_PHOTOS && (
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="grid h-24 w-24 place-items-center rounded-lg border-2 border-dashed border-gray-400 text-gray-600 hover:border-primary-500 hover:text-primary-600"
          >
            <span className="text-center text-xs">
              <span className="block text-2xl leading-none">＋</span>
              사진 {value.length}/{MAX_PHOTOS}
            </span>
          </button>
        )}
      </div>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        className="sr-only"
        onChange={(e) => add(e.target.files)}
        aria-label="사진 선택"
      />
      <p className="mt-1 text-xs text-gray-500">JPG·PNG·WEBP, 최대 {MAX_PHOTOS}장. 첫 번째 사진이 대표 사진이 돼요.</p>
      {error && <p className="mt-1 text-xs text-danger-600">{error}</p>}
    </div>
  );
}

// 상세 화면용 사진 묶음
export function PhotoGallery({ paths, alt }: { paths: string[]; alt: string }) {
  const [current, setCurrent] = useState(0);
  if (!paths.length) return null;
  return (
    <div>
      <div className="overflow-hidden rounded-xl bg-gray-100">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={photoUrl(paths[current])} alt={`${alt} 사진 ${current + 1}`} className="mx-auto max-h-[420px] w-full object-contain" />
      </div>
      {paths.length > 1 && (
        <div className="mt-2 flex gap-2">
          {paths.map((p, i) => (
            <button
              key={p}
              onClick={() => setCurrent(i)}
              aria-label={`사진 ${i + 1} 보기`}
              className={`h-16 w-16 overflow-hidden rounded-lg border-2 ${i === current ? "border-primary-500" : "border-transparent"}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={photoUrl(p)} alt="" className="h-full w-full object-cover" />
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
