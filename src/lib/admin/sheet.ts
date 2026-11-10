// 엑셀 읽기·쓰기 (브라우저 전용, 관리자 화면). 라이브러리는 이 기능을 쓸 때만 불러온다.
// - 읽기: read-excel-file (.xlsx) + 직접 만든 CSV 해석 (UTF-8, 안 되면 CP949)
// - 쓰기: write-excel-file (.xlsx)
// 예전 SheetJS(xlsx)는 npm 판에 보안 취약점이 남아 있어 바꿨다.

export type SheetRecord = Record<string, string>;

// 칸 값을 글자로 (날짜는 YYYY-MM-DD, 빈 칸은 "")
function cellText(v: unknown): string {
  if (v === null || v === undefined) return "";
  if (v instanceof Date) return Number.isNaN(v.getTime()) ? "" : v.toISOString().slice(0, 10);
  return String(v);
}

// 첫 줄을 칸 이름으로 읽어 행마다 { 칸 이름: 값 }
function toRecords(rows: unknown[][]): SheetRecord[] {
  const [header = [], ...body] = rows.filter((r) => r.some((v) => cellText(v).trim() !== ""));
  const names = header.map((h) => cellText(h).trim());
  return body.map((r) => Object.fromEntries(names.map((h, i) => [h, cellText(r[i]).trim()]).filter(([h]) => h)));
}

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows;
}

function decodeText(buf: ArrayBuffer) {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("euc-kr").decode(buf); // 공공데이터포털 CSV는 대부분 CP949
  }
}

// 파일의 첫 번째 시트(CSV면 파일 전체)를 읽는다
export async function readFirstSheet(file: File): Promise<{ sheet: string; records: SheetRecord[] }> {
  if (/\.csv$/i.test(file.name)) {
    return { sheet: "CSV", records: toRecords(parseCsv(decodeText(await file.arrayBuffer()))) };
  }
  if (!/\.xlsx$/i.test(file.name)) {
    throw new Error("엑셀(.xlsx) 또는 CSV 파일만 읽을 수 있어요. 예전 형식(.xls)은 엑셀에서 '다른 이름으로 저장 → .xlsx'로 바꿔 주세요.");
  }
  const { default: readXlsxFile } = await import("read-excel-file/browser");
  const sheets = await readXlsxFile(file);
  const first = sheets[0];
  if (!first) throw new Error("시트가 없는 파일이에요.");
  return { sheet: first.sheet, records: toRecords(first.data as unknown[][]) };
}

export type SheetSpec = { name: string; header: string[]; rows: Record<string, unknown>[] };

// 시트 여러 장을 .xlsx로 내려받기. 칸 순서는 header를 따른다
export async function downloadSheets(fileName: string, sheets: SheetSpec[]) {
  const { default: writeXlsxFile } = await import("write-excel-file/browser");
  const cell = (v: unknown) => {
    if (v === null || v === undefined || v === "") return null;
    if (typeof v === "number" && Number.isFinite(v)) return v;
    if (typeof v === "boolean") return v ? "예" : "아니오";
    if (Array.isArray(v)) return v.join(", ");
    if (typeof v === "object") return JSON.stringify(v);
    return String(v);
  };
  await writeXlsxFile(
    sheets.map((s) => ({
      sheet: s.name.slice(0, 31), // 엑셀 시트 이름은 31자까지
      data: [
        s.header.map((h) => ({ value: h, fontWeight: "bold" as const })),
        ...s.rows.map((r) => s.header.map((h) => cell(r[h]))),
      ],
    })),
  ).toFile(fileName);
}

// 키 순서대로 칸 이름 목록 (rows의 첫 행 기준, 없으면 빈 목록)
export const headerOf = (rows: Record<string, unknown>[]) => Object.keys(rows[0] ?? {});
