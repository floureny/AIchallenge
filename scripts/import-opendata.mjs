// 공공데이터 파일(CSV·XLSX) → Supabase resources(source='opendata') 등록
// 실행: npm run import -- "<폴더 경로>"            (등록)
//       npm run import -- "<폴더 경로>" --dry-run  (변환·중복 검사 결과만 출력)
//
// 처리 순서: 파일별 변환 → 좌표 보완(공유누리 같은 주소 → OSM 지오코딩) → 공유누리 중복 제외 → 등록

import { createClient } from "@supabase/supabase-js";
import fs from "node:fs";
import path from "node:path";
import readXlsxFile from "read-excel-file/node";
import { parseRegion } from "./lib/region.mjs";

const { SYNC_TOKEN, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = process.env;
const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);

const dir = process.argv[2];
const dryRun = process.argv.includes("--dry-run");
if (!dir) {
  console.error('사용법: npm run import -- "<폴더 경로>" [--dry-run]');
  process.exit(1);
}
const TODAY = new Date().toISOString().slice(0, 10);

// ---------- 파일 읽기 ----------

function readText(file) {
  const buf = fs.readFileSync(file);
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(buf).replace(/^﻿/, "");
  } catch {
    return new TextDecoder("euc-kr").decode(buf); // 공공데이터포털 CSV는 대부분 CP949
  }
}

function parseCsv(text) {
  const rows = [];
  let row = [], field = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') (field += '"'), i++;
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") row.push(field), (field = "");
    else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field), rows.push(row), (row = []), (field = "");
    } else field += c;
  }
  if (field || row.length) row.push(field), rows.push(row);
  const [header, ...body] = rows.filter((r) => r.some((v) => v.trim()));
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), (r[i] ?? "").trim()])));
}

// 첫 번째 시트를 읽어 headerRow번째 줄(0부터)을 칸 이름으로
async function readXlsx(file, headerRow = 0) {
  const [first] = await readXlsxFile(file);
  const rows = first.data.map((r) => r.map((v) => (v === null ? "" : v)));
  const header = rows[headerRow].map((h) => String(h).trim());
  return rows
    .slice(headerRow + 1)
    .filter((r) => r.some((v) => String(v).trim()))
    .map((r) => Object.fromEntries(header.map((h, i) => [h, typeof r[i] === "string" ? r[i].trim() : r[i]])));
}

// ---------- 공통 정리 ----------

// 도로명: '언주로', '의총로', '봉은사로114길', '고려대로7다길', '구갈로60번길'
const ROAD = "(?:로|길)(?:\\d+[가-힣]?(?:번)?길)?";

const num = (v) => {
  const n = parseFloat(String(v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
};

// 한국 범위로 위경도 판별 (원본에서 뒤바뀐 경우 보정)
function fixLatLng(a, b) {
  const x = num(a), y = num(b);
  if (x == null || y == null) return { lat: null, lng: null };
  if (x > 32 && x < 39.5 && y > 124 && y < 132) return { lat: x, lng: y };
  if (y > 32 && y < 39.5 && x > 124 && x < 132) return { lat: y, lng: x };
  return { lat: null, lng: null };
}

const excelDate = (v) =>
  typeof v === "number" ? new Date(Math.round((v - 25569) * 86400000)).toISOString().slice(0, 10) : String(v || "") || null;

function dateFromFilename(file) {
  const m = path.basename(file).match(/(20\d{2})(\d{2})(\d{2})/);
  return m ? `${m[1]}-${m[2]}-${m[3]}` : null;
}

function datasetName(file) {
  return path.basename(file).replace(/\.(csv|xlsx)$/i, "").replace(/_?\d{8}$/, "");
}

// ---------- 파일별 변환기 ----------
// 각 변환기는 표준 양식 행 배열을 돌려준다. (좌표가 없으면 lat/lng null → 이후 보완)

const ADAPTERS = [
  {
    match: /대구광역시 북구_공유개방 주차장/,
    convert(file) {
      return parseCsv(readText(file)).map((r) => {
        const expired = r["약정종료일"] && r["약정종료일"] < TODAY;
        return {
          external_id: `daegu-bukgu-parking:${r["순번"]}`,
          name: `${r["주차장명"]} 공유주차장`,
          address: r["지번주소"],
          ...fixLatLng(r["위도"], r["경도"]),
          capacity: num(r["면수"]),
          open_hours: daeguHours(r["개방시간"]),
          provider: "대구광역시 북구",
          apply_method: "대구 북구청 교통과 문의",
          description: [
            `민간·학교 부설주차장 공유 개방 (약정 ${r["약정시작일"]} ~ ${r["약정종료일"]})`,
            r["높이제한시설"] && r["높이제한시설"] !== "해당없음" ? `높이제한: ${r["높이제한시설"]}` : null,
            expired ? "※ 개방 약정 기간이 지나 재약정 여부 확인이 필요합니다." : null,
          ].filter(Boolean).join("\n"),
          // 약정이 끝난 곳은 '확인 필요'로 두고 국민 화면에는 보이지 않게
          status: expired ? "pending" : "approved",
        };
      });
    },
  },
  {
    match: /공무원연금공단_주차장 개방현황/,
    convert(file) {
      return parseCsv(readText(file)).map((r) => ({
        external_id: `geps-parking:${r["위치"]}`,
        name: `공무원연금공단 ${r["위치"]} 주차장`,
        address: r["주소"],
        lat: null,
        lng: null,
        fee: r["요금"],
        open_hours: [
          `${r["개방날짜"]} ${r["개방시간"]}`,
          r["미개방날짜"] && !/^없음/.test(r["미개방날짜"]) ? `미개방: ${r["미개방날짜"]}` : null,
        ].filter(Boolean).join(" / "),
        provider: "공무원연금공단",
        description: [
          r["무료개방시간"] && `무료 개방: ${r["무료개방시간"]}`,
          r["명절무료개방유무"] === "O" ? "명절 무료 개방" : null,
        ].filter(Boolean).join("\n"),
        data_date: r["데이터기준일"] || null,
      }));
    },
  },
  {
    match: /광진구_주차난 해소를 위한 유휴주차공간/,
    async convert(file) {
      // 1행은 영문 컬럼명, 2행이 한글 컬럼명
      return (await readXlsx(file, 1)).map((r) => {
        const bld = String(r["새주소-건물번호"]).replace(/-0+$/, "").replace(/^0+/, "");
        const road = r["새주소-도로명"] ? `서울특별시 광진구 ${r["새주소-도로명"]} ${bld}` : null;
        const paid = String(r["유무료"]) === "1";
        const fee = paid
          ? [
              r["일반-기본단위시간"] && `${r["일반-기본단위시간"]}분 ${Number(r["일반-기본단위금액"]).toLocaleString()}원`,
              r["일반-추가단위시간"] && `추가 ${r["일반-추가단위시간"]}분당 ${Number(r["일반-추가단위금액"]).toLocaleString()}원`,
              r["일반-1일(전일)"] && `1일 ${Number(r["일반-1일(전일)"]).toLocaleString()}원`,
              r["일반-1월(정기권)"] && `월 ${Number(r["일반-1월(정기권)"]).toLocaleString()}원`,
            ].filter(Boolean).join(", ") || "유료"
          : "무료";
        const special = [
          ["장애인", r["전용주차구획-장애인"]],
          ["경차", r["전용주차구획-경차"]],
          ["여성우선", r["전용주차구획-여성우선"]],
          ["전기차", r["전용주차구획-전기차"]],
          ["나눔카", r["전용주차구획-나눔카"]],
        ].filter(([, v]) => Number(v) > 0);
        return {
          external_id: `gwangjin-idle-parking:${r["연번"]}`,
          name: r["주차장이름"],
          address: road ?? r["주소(지번)"],
          address_detail: r["주소(지번)"],
          ...fixLatLng(r["위도"], r["경도"]),
          capacity: num(r["계획주차면수"]),
          fee,
          provider: "서울특별시 광진구",
          apply_method: "광진구청 주차관리과 문의",
          description: [
            "주차난 해소를 위한 유휴 부설주차장 개방",
            special.length ? `전용구획: ${special.map(([k, v]) => `${k} ${v}면`).join(", ")}` : null,
          ].filter(Boolean).join("\n"),
          data_date: excelDate(r["최종작성일"]),
        };
      });
    },
  },
  {
    match: /한국국토정보공사 주차장 정보/,
    convert(file) {
      const rows = parseCsv(readText(file)).filter((r) => r["주소"]);
      // 본부와 지사가 같은 건물을 쓰거나 같은 지사가 두 번 적힌 경우 하나로 합친다
      const byAddr = new Map();
      for (const r of rows) {
        const address = LX_ADDRESS_FIX[r["부서명"]] ?? cleanLxAddress(r["주소"]);
        const key = address.replace(/\s+/g, "");
        const g = byAddr.get(key) ?? { address, raw: r, depts: [], phones: new Set() };
        if (!g.depts.includes(r["부서명"])) g.depts.push(r["부서명"]);
        if (r["전화번호"]) g.phones.add(r["전화번호"]);
        byAddr.set(key, g);
      }
      return [...byAddr.values()].map(({ address, raw: r, depts, phones }) => {
        const name = depts[0] === "한국국토정보공사" ? "본사" : depts.join("·");
        return {
          coordHint: { org: "국토정보|LX", dept: depts[0] },
          external_id: `lx-parking:${depts[0]}`,
          name: `한국국토정보공사 ${name} 주차장`,
          address,
          address_detail: r["주소"] !== address ? r["주소"] : null,
          lat: null,
          lng: null,
          fee: r["주차장 이용료"] || null,
          open_hours: r["주차장 운영시간"] || null,
          provider: "한국국토정보공사",
          contact: [...phones].join(", ") || null,
          description: r["기타"] || null,
        };
      });
    },
  },
];

// 원본은 '+'를 요일 나열('토+일요일')과 조건 구분('07:00+공휴일') 모두에 쓴다
function daeguHours(s) {
  const DAY = "(?:월|화|수|목|금|토|일|평일|공휴일)(?:요일)?";
  return s
    .replace(/∼/g, "~")
    .replace(new RegExp(`(${DAY})\\s*\\+\\s*(?=${DAY})`, "g"), "$1·")
    .replace(new RegExp(`(${DAY})\\s*\\+\\s*(?=${DAY})`, "g"), "$1·") // '일+월+화요일'처럼 연속된 경우
    .replace(/\s*\+\s*/g, " / ");
}

// 건물번호와 지번이 붙어 있어 규칙으로 나눌 수 없는 주소는 직접 바로잡는다
const LX_ADDRESS_FIX = {
  정읍지사: "전라북도 정읍시 명륜길 15-3",
  무주지사: "전라북도 무주군 무주읍 신교로3길 11",
  순천지사: "전라남도 순천시 대석길 49",
  합천지사: "경상남도 합천군 합천읍 동서로 141-4",
};

// 국토정보공사 주소는 도로명 건물번호 뒤에 층·건물명이 붙어 있어(예: '은평로 1813층') 도로명 주소만 남긴다
function cleanLxAddress(raw) {
  let s = raw.replace(/\(.*$/, "").trim();
  // '…로 181' + '3층' 처럼 번호에 층수가 붙은 경우: 끝의 'N층'을 떼고 남은 번호 사용
  const m = s.match(new RegExp(`^(.*?${ROAD})\\s*(\\d+(?:-\\d+)?)(.*)$`));
  if (!m) return s;
  let [, road, no, rest] = m;
  // 번호에 층·호수가 붙어 있음: '1813층' → 181(3층), '545407호' → 545(407호)
  if (/^층/.test(rest) && no.length > 1) no = no.slice(0, -1);
  if (/^호/.test(rest) && no.replace("-", "").length >= 5) no = no.slice(0, -3);
  return `${road} ${no}`.replace(/\s+/g, " ").trim();
}

// ---------- 좌표 보완 ----------

const CACHE_FILE = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, "$1")), ".geocode-cache.json");
const cache = fs.existsSync(CACHE_FILE) ? JSON.parse(fs.readFileSync(CACHE_FILE, "utf8")) : {};

const roadKey = (addr) => {
  const m = (addr ?? "").match(new RegExp(`([가-힣0-9·]*${ROAD})\\s*(\\d+(?:-\\d+)?)`));
  return m ? `${m[1]} ${m[2]}` : null;
};

async function coordsFromEshare(row) {
  const key = roadKey(row.address);
  const { sigungu } = parseRegion(row.address);
  if (!key || !sigungu) return null;
  const { data } = await supabase
    .from("resources")
    .select("lat,lng,address")
    .eq("source", "eshare")
    .eq("sigungu", sigungu)
    .ilike("address", `%${key}%`)
    .not("lat", "is", null)
    .limit(1);
  return data?.[0] ? { lat: data[0].lat, lng: data[0].lng, how: "공유누리 같은 주소" } : null;
}

// 같은 기관 지사의 다른 시설(회의실 등)이 공유누리에 있으면 그 위치를 쓴다
async function coordsFromEshareByName(row) {
  if (!row.coordHint) return null;
  const { org, dept } = row.coordHint;
  const { sigungu } = parseRegion(row.address);
  let q = supabase
    .from("resources")
    .select("lat,lng,name,address_detail")
    .eq("source", "eshare")
    .ilike("name", `%${dept}%`)
    .not("lat", "is", null)
    .limit(20);
  if (sigungu) q = q.eq("sigungu", sigungu);
  const { data } = await q;
  // 지사명만 같은 다른 기관 시설(예: 한전 가평지사)을 피하려고 기관명이 함께 적힌 것만 인정
  const hit = (data ?? []).find((r) => org.split("|").some((o) => (r.name + (r.address_detail ?? "")).includes(o)));
  return hit ? { lat: hit.lat, lng: hit.lng, how: "공유누리 같은 기관 시설" } : null;
}

async function nominatim(q) {
  if (!(q in cache)) {
    await new Promise((r) => setTimeout(r, 1100)); // Nominatim 이용 정책: 초당 1회
    const res = await fetch(
      `https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=kr&q=${encodeURIComponent(q)}`,
      { headers: { "User-Agent": "seorosero-prototype/0.1" } },
    );
    const [hit] = await res.json();
    cache[q] = hit ? { lat: +hit.lat, lng: +hit.lon, cls: hit.class, name: hit.display_name } : null;
    fs.writeFileSync(CACHE_FILE, JSON.stringify(cache, null, 1));
  }
  return cache[q];
}

async function coordsFromOsm(row) {
  const { sido, sigungu } = parseRegion(row.address);
  // 같은 시군구 안에서 찾은 결과만 인정
  const inArea = (hit) => hit && (!sigungu || hit.name.includes(sigungu.replace(/[시군구]$/, "")));

  const exact = await nominatim(row.address);
  if (inArea(exact)) {
    return { lat: exact.lat, lng: exact.lng, how: exact.cls === "highway" ? "OSM 도로 기준 대략" : "OSM 주소" };
  }
  // 건물번호를 못 찾으면 도로 이름만으로 (도로 중심점이라 대략 위치)
  const road = roadKey(row.address)?.split(" ")[0];
  if (!road || !sigungu) return null;
  const approx = await nominatim(`${road}, ${sigungu}, ${sido}`);
  return inArea(approx) ? { lat: approx.lat, lng: approx.lng, how: "OSM 도로 기준 대략" } : null;
}

// ---------- 공유누리 중복 검사 ----------

async function findEshareDuplicate(row) {
  if (!row.lat) return null;
  const { data } = await supabase.rpc("nearby_resources", {
    p_lat: row.lat,
    p_lng: row.lng,
    p_radius_km: 0.15,
    p_source: "eshare",
  });
  // 150m 안의 공유누리 주차장 중
  //  ① 도로명주소(도로+건물번호)가 같거나
  //  ② 기관·건물명(이름 첫 단어)이 같으면 같은 주차장으로 본다
  // ('천안지사'처럼 다른 기관과 겹치는 지사명만으로는 판정하지 않음)
  const key = roadKey(row.address);
  const org = row.name.replace(/주차장|공유/g, "").trim().split(/\s+/)[0];
  return (
    (data ?? []).find((r) => {
      const text = r.name + " " + (r.address_detail ?? "");
      if (!/주차/.test(text)) return false;
      return (key && (r.address ?? "").includes(key)) || (org.length >= 2 && text.includes(org));
    }) ?? null
  );
}

// ---------- 실행 ----------

const report = [];
const toInsert = [];

for (const file of fs.readdirSync(dir).map((f) => path.join(dir, f))) {
  const adapter = ADAPTERS.find((a) => a.match.test(path.basename(file)));
  if (!adapter) {
    report.push({ file: path.basename(file), result: "변환기 없음 — 건너뜀" });
    continue;
  }
  const rows = await adapter.convert(file);
  const stats = { file: path.basename(file), total: rows.length, dup: [], insert: 0, pending: 0, noCoords: [], geocoded: {} };

  for (const row of rows) {
    Object.assign(row, parseRegion(row.address));
    row.category = "parking";
    row.data_source = datasetName(file);
    row.data_date ??= dateFromFilename(file);

    if (!row.lat) {
      const found =
        (await coordsFromEshare(row)) ?? (await coordsFromEshareByName(row)) ?? (await coordsFromOsm(row));
      if (found) {
        row.lat = found.lat;
        row.lng = found.lng;
        stats.geocoded[found.how] = (stats.geocoded[found.how] ?? 0) + 1;
        row.raw = { geocode: found.how };
        if (found.how.includes("대략")) {
          row.description = [row.description, "※ 지도 위치는 도로 기준 대략 위치입니다. 정확한 위치는 주소를 확인하세요."]
            .filter(Boolean)
            .join("\n");
        }
      } else stats.noCoords.push(row.name);
    }

    delete row.coordHint;
    const dup = await findEshareDuplicate(row);
    if (dup) {
      stats.dup.push(`${row.name} ↔ 공유누리 '${dup.name}'`);
      continue;
    }
    if (row.status === "pending") stats.pending++;
    stats.insert++;
    toInsert.push(row);
  }
  report.push(stats);
}

for (const s of report) {
  console.log(`\n■ ${s.file}`);
  if (s.result) {
    console.log(`  ${s.result}`);
    continue;
  }
  console.log(`  전체 ${s.total}건 → 등록 ${s.insert}건 (그중 확인 필요 ${s.pending}건), 공유누리 중복 ${s.dup.length}건`);
  if (Object.keys(s.geocoded).length) console.log(`  좌표 보완: ${JSON.stringify(s.geocoded)}`);
  if (s.noCoords.length) console.log(`  좌표 못 찾음 ${s.noCoords.length}건: ${s.noCoords.join(", ")}`);
  for (const d of s.dup) console.log(`  중복: ${d}`);
}

if (dryRun) {
  fs.writeFileSync(path.join(path.dirname(CACHE_FILE), ".import-preview.json"), JSON.stringify(toInsert, null, 1));
  console.log(`\n(dry-run) 등록 예정 ${toInsert.length}건 — scripts/.import-preview.json`);
} else {
  for (let i = 0; i < toInsert.length; i += 200) {
    const { error } = await supabase.rpc("import_opendata_batch", { p_token: SYNC_TOKEN, p_rows: toInsert.slice(i, i + 200) });
    if (error) throw new Error(`DB 저장 실패: ${error.message}`);
  }
  console.log(`\n등록 완료: ${toInsert.length}건`);
}
