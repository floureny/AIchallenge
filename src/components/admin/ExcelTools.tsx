"use client";

import { useRef, useState } from "react";
import { adminCall, ADMIN_SOURCE_LABEL, LINK_STATE } from "@/lib/admin/client";
import { EXPORT_COLUMNS, IMPORT_COLUMNS, parseSheet, type ParsedRow } from "@/lib/admin/excel";
import type { AdminSource, LinkState, ResourceFilter } from "@/lib/admin/types";
import { categoryOf, SIDO_LIST } from "@/lib/categories";
import type { Category } from "@/lib/types";
import { inputCls, primaryBtn } from "../ui";
import { AdminPage, Card, selectCls, smallBtn } from "./ui";

const BATCH = 200; // 저장할 때 검색 표·품질 점수도 함께 계산되므로 관리 키 8초 제한 안에 들게 작게
// 엑셀 라이브러리는 이 화면에서만 쓰므로 필요할 때 불러온다
const loadXlsx = () => import("xlsx");

function download(wb: unknown, name: string, XLSX: typeof import("xlsx")) {
  XLSX.writeFile(wb as import("xlsx").WorkBook, name, { compression: true });
}

export default function ExcelTools() {
  return (
    <AdminPage title="엑셀 가져오기·내보내기" desc="지자체 자원 목록을 엑셀로 한 번에 등록하고, 등록된 자원을 엑셀로 내려받아요.">
      <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
        <ImportPanel />
        <ExportPanel />
      </div>
    </AdminPage>
  );
}

// ---------- 가져오기 ----------

function ImportPanel() {
  const fileRef = useRef<HTMLInputElement>(null);
  const [source, setSource] = useState<"local" | "private">("local");
  const [label, setLabel] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [parsed, setParsed] = useState<{ rows: ParsedRow[]; unknownHeaders: string[]; sheet: string } | null>(null);
  const [onlyErrors, setOnlyErrors] = useState(false);
  const [progress, setProgress] = useState<string | null>(null);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);

  // 내보낸 파일을 다시 올릴 때: 공유누리·서울시 자료나 다른 출처 행을 고른 출처로 넣으면 같은 자원이 둘로 생기므로 막는다
  const checked = (parsed?.rows ?? []).map((r) =>
    r.origin && r.origin !== ADMIN_SOURCE_LABEL[source]
      ? {
          ...r,
          errors: [
            ...r.errors,
            r.origin === ADMIN_SOURCE_LABEL.eshare || r.origin === ADMIN_SOURCE_LABEL.seoul
              ? `${r.origin} 자료는 매일 동기화로 갱신돼 가져올 수 없어요`
              : `출처가 '${r.origin}'인 행이에요 (등록 출처를 바꾸거나 행을 빼 주세요)`,
          ],
        }
      : r,
  );
  const valid = checked.filter((r) => r.errors.length === 0);
  const invalid = checked.filter((r) => r.errors.length > 0);
  const shown = (onlyErrors ? invalid : checked).slice(0, 100);

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    setResult(null);
    setFileName(file.name);
    if (!label) setLabel(file.name.replace(/\.(xlsx|xls|csv)$/i, ""));
    try {
      const XLSX = await loadXlsx();
      const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
      const sheet = wb.SheetNames[0];
      const records = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheet], { defval: "", raw: false });
      if (records.length > 20000) throw new Error("한 파일에 20,000행까지 가져올 수 있어요. 나눠서 올려 주세요.");
      setParsed({ ...parseSheet(records), sheet });
    } catch (e) {
      setParsed(null);
      setResult({ ok: false, text: `파일을 읽지 못했어요: ${(e as Error).message}` });
    }
    if (fileRef.current) fileRef.current.value = "";
  };

  const runImport = async () => {
    let inserted = 0;
    let updated = 0;
    setResult(null);
    try {
      for (let i = 0; i < valid.length; i += BATCH) {
        setProgress(`${Math.min(i + BATCH, valid.length).toLocaleString()} / ${valid.length.toLocaleString()}행 저장 중…`);
        const r = await adminCall<{ inserted: number; updated: number }>("admin_import_resources", {
          p_source: source,
          p_rows: valid.slice(i, i + BATCH).map((x) => x.row),
          p_label: label || fileName,
        });
        inserted += r.inserted;
        updated += r.updated;
      }
      setResult({ ok: true, text: `가져오기를 마쳤어요. 새로 등록 ${inserted.toLocaleString()}건, 고침 ${updated.toLocaleString()}건${invalid.length ? `, 오류로 건너뜀 ${invalid.length.toLocaleString()}건` : ""}.` });
      setParsed(null);
      setFileName(null);
    } catch (e) {
      setResult({ ok: false, text: `${(e as Error).message} (앞서 저장된 ${(inserted + updated).toLocaleString()}건은 반영됐어요)` });
    } finally {
      setProgress(null);
    }
  };

  const downloadTemplate = async () => {
    const XLSX = await loadXlsx();
    const wb = XLSX.utils.book_new();
    const rows = [0, 1].map((i) => Object.fromEntries(IMPORT_COLUMNS.map((c) => [c.header, c.example[i]])));
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: IMPORT_COLUMNS.map((c) => c.header) }), "자원목록");
    XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(IMPORT_COLUMNS.map((c) => ({ 칸: c.header, 설명: c.note }))), "작성안내");
    download(wb, "서로서로_자원등록_양식.xlsx", XLSX);
  };

  return (
    <Card title="일괄 가져오기 (import)" desc="첫 번째 시트의 첫 줄을 칸 이름으로 읽어요. 저장 전에 미리보기에서 오류를 확인할 수 있어요." action={<button onClick={downloadTemplate} className={smallBtn}>⬇ 양식 내려받기</button>}>
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">등록 출처</span>
          <select value={source} onChange={(e) => setSource(e.target.value as "local" | "private")} className={`${selectCls} w-full`}>
            <option value="local">지자체 등록</option>
            <option value="private">민간</option>
          </select>
        </label>
        <label className="block">
          <span className="mb-1 block text-sm font-medium text-gray-700">자료 이름 (원본 표시)</span>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="예) 광진구 공영주차장 2026-10" className={inputCls} />
        </label>
      </div>

      <button
        onClick={() => fileRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onFile(e.dataTransfer.files[0]);
        }}
        className="mt-3 w-full rounded-xl border-2 border-dashed border-gray-400 p-6 text-center text-sm text-gray-600 hover:border-primary-500 hover:text-primary-700"
      >
        <span className="block text-2xl" aria-hidden>
          📄
        </span>
        {fileName ? <b className="text-gray-900">{fileName}</b> : "엑셀(xlsx·xls)·CSV 파일을 끌어다 놓거나 눌러서 고르세요"}
      </button>
      <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="sr-only" aria-label="가져올 파일 선택" onChange={(e) => onFile(e.target.files?.[0])} />

      {parsed && (
        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3 text-sm">
            <span>
              <b>{parsed.rows.length.toLocaleString()}</b>행 읽음 ({parsed.sheet})
            </span>
            <span className="text-success-700">✓ 가져올 수 있음 {valid.length.toLocaleString()}</span>
            {invalid.length > 0 && <span className="font-semibold text-danger-700">✕ 오류 {invalid.length.toLocaleString()}</span>}
            {invalid.length > 0 && (
              <label className="ml-auto flex items-center gap-1.5 text-gray-700">
                <input type="checkbox" checked={onlyErrors} onChange={(e) => setOnlyErrors(e.target.checked)} />
                오류 행만 보기
              </label>
            )}
          </div>
          {parsed.unknownHeaders.length > 0 && (
            <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
              알 수 없는 칸은 무시해요: {parsed.unknownHeaders.join(", ")} — 양식의 칸 이름을 확인해 주세요.
            </p>
          )}
          <div className="max-h-96 overflow-auto rounded-lg border border-gray-200">
            <table className="w-full min-w-[720px] text-xs">
              <thead className="sticky top-0 bg-gray-100 text-gray-700">
                <tr>
                  <th className="px-2 py-1.5 text-left">행</th>
                  <th className="px-2 py-1.5 text-left">자원명</th>
                  <th className="px-2 py-1.5 text-left">분류</th>
                  <th className="px-2 py-1.5 text-left">주소 · 지역</th>
                  <th className="px-2 py-1.5 text-left">좌표</th>
                  <th className="px-2 py-1.5 text-left">확인</th>
                </tr>
              </thead>
              <tbody>
                {shown.map(({ row, errors }) => (
                  <tr key={row._row} className={`border-t border-gray-100 ${errors.length ? "bg-danger-50" : ""}`}>
                    <td className="px-2 py-1.5 tabular-nums text-gray-500">{row._row}</td>
                    <td className="px-2 py-1.5 font-medium text-gray-900">{row.name || "-"}</td>
                    <td className="px-2 py-1.5">{CATEGORY_LABEL(row.category)}</td>
                    <td className="px-2 py-1.5 text-gray-700">
                      {row.address ?? "-"}
                      <span className="block text-gray-500">{[row.sido, row.sigungu].filter(Boolean).join(" ")}</span>
                    </td>
                    <td className="px-2 py-1.5 tabular-nums text-gray-600">{row.lat != null ? `${row.lat}, ${row.lng}` : "-"}</td>
                    <td className="px-2 py-1.5">{errors.length ? <span className="text-danger-700">✕ {errors.join(" · ")}</span> : <span className="text-success-700">✓</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(onlyErrors ? invalid : checked).length > 100 && <p className="text-xs text-gray-500">처음 100행만 보여요.</p>}
          <button disabled={!valid.length || !!progress} onClick={runImport} className={`${primaryBtn} w-full py-3 text-base`}>
            {progress ?? `${ADMIN_SOURCE_LABEL[source]} 자원으로 ${valid.length.toLocaleString()}행 가져오기${invalid.length ? ` (오류 ${invalid.length}행 제외)` : ""}`}
          </button>
          <p className="text-xs text-gray-500">같은 관리번호(없으면 같은 이름+주소)가 이미 있으면 새로 만들지 않고 내용을 고쳐요. 가져온 자원은 바로 나눔터에 표출돼요.</p>
        </div>
      )}
      {result && <p className={`mt-3 rounded-lg p-3 text-sm ${result.ok ? "bg-success-50 text-success-700" : "bg-danger-50 text-danger-700"}`}>{result.text}</p>}
    </Card>
  );
}

const CATEGORY_LABEL = (c: Category) => {
  const cat = categoryOf(c);
  return cat.value === c ? cat.label : <span className="text-danger-700">{String(c ?? "-")}</span>;
};

// ---------- 내보내기 ----------

function ExportPanel() {
  const [filter, setFilter] = useState<ResourceFilter>({});
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async () => {
    setError(null);
    const p = Object.fromEntries(Object.entries(filter).filter(([, v]) => v));
    const all: Record<string, unknown>[] = [];
    try {
      for (let offset = 0; ; offset += 5000) {
        setProgress(`${all.length.toLocaleString()}건 받는 중…`);
        const chunk = await adminCall<Record<string, unknown>[]>("admin_export_resources", { p, p_offset: offset, p_limit: 5000 });
        all.push(...chunk);
        if (chunk.length < 5000 || all.length >= 100_000) break;
      }
      setProgress("엑셀 만드는 중…");
      const XLSX = await loadXlsx();
      const rows = all.map((r) => {
        const out: Record<string, unknown> = {
          ...r,
          source_label: ADMIN_SOURCE_LABEL[r.source as AdminSource] ?? r.source,
          category_label: categoryOf(r.category as Category).label,
          status_label: r.status === "approved" ? "표출" : r.status === "hidden" ? "숨김" : "대기",
          stale_label: Date.parse(String(r.last_refreshed)) < Date.now() - 90 * 86_400_000 ? "갱신 필요" : "",
          link_label: LINK_STATE[r.link_state as LinkState]?.label ?? "",
          last_refreshed: String(r.last_refreshed ?? "").slice(0, 10),
        };
        return Object.fromEntries(EXPORT_COLUMNS.map((c) => [c.header, out[c.key] ?? ""]));
      });
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(rows, { header: EXPORT_COLUMNS.map((c) => c.header) }), "자원목록");
      const stamp = new Date().toISOString().slice(0, 10);
      download(wb, `서로서로_자원_${filter.sido ?? "전체"}_${stamp}.xlsx`, XLSX);
      setProgress(`${all.length.toLocaleString()}건을 내려받았어요.`);
    } catch (e) {
      setProgress(null);
      setError((e as Error).message);
    }
  };

  return (
    <Card title="내보내기 (export)" desc="고른 조건의 자원을 모든 칸과 품질·갱신·링크 상태까지 엑셀로 받아요. 받은 파일을 고쳐서 그대로 다시 가져올 수 있어요.">
      <div className="space-y-2">
        <select aria-label="출처" value={filter.source ?? ""} onChange={(e) => setFilter({ ...filter, source: (e.target.value || undefined) as AdminSource })} className={`${selectCls} w-full`}>
          <option value="">전체 출처</option>
          {Object.entries(ADMIN_SOURCE_LABEL).map(([k, v]) => (
            <option key={k} value={k}>
              {v}
            </option>
          ))}
        </select>
        <select aria-label="시·도" value={filter.sido ?? ""} onChange={(e) => setFilter({ ...filter, sido: e.target.value || undefined })} className={`${selectCls} w-full`}>
          <option value="">전체 지역</option>
          {SIDO_LIST.map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <select aria-label="점검 항목" value={filter.flag ?? ""} onChange={(e) => setFilter({ ...filter, flag: (e.target.value || undefined) as ResourceFilter["flag"] })} className={`${selectCls} w-full`}>
          <option value="">전체 자원</option>
          <option value="stale">갱신 필요 (90일↑)</option>
          <option value="dead">끊긴 링크</option>
          <option value="lowq">품질 50% 미만</option>
          <option value="nolink">예약 링크 없음</option>
        </select>
      </div>
      <button onClick={run} disabled={!!progress && progress.endsWith("…")} className={`${primaryBtn} mt-3 w-full py-2.5`}>
        ⬇ 엑셀로 내려받기
      </button>
      {progress && <p className="mt-2 text-sm text-gray-700">{progress}</p>}
      {error && <p className="mt-2 rounded-lg bg-danger-50 p-2 text-sm text-danger-700">{error}</p>}
      <p className="mt-3 text-xs text-gray-500">전체(약 5.9만 건)를 받으면 1분 정도 걸릴 수 있어요. 한 번에 10만 건까지 받아요.</p>
    </Card>
  );
}
