// 서울시 공공서비스예약(서울 열린데이터광장 OpenAPI) → Supabase resources(source='seoul')
// 실행: npm run sync:seoul
// 종합 목록(tvYeyakCOllect: 체육시설·시설대관·교육·문화행사·진료)을 모두 받고, 서울시가 내린 서비스는 지운다.

import { createClient } from "@supabase/supabase-js";
import { logSyncRun } from "./lib/sync-log.mjs";

const { SEOUL_OPENAPI_KEY, SYNC_TOKEN, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } = process.env;

if (!SEOUL_OPENAPI_KEY || !SYNC_TOKEN || !NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
  console.error(".env.local에 SEOUL_OPENAPI_KEY, SYNC_TOKEN, Supabase URL·키가 있어야 합니다.");
  process.exit(1);
}

const SERVICE = "tvYeyakCOllect";
const PAGE = 1000; // 서울 OpenAPI는 한 번에 최대 1000건
const BATCH = 200; // DB 저장 단위

const SEOUL_GU = new Set([
  "종로구", "중구", "용산구", "성동구", "광진구", "동대문구", "중랑구", "성북구", "강북구", "도봉구", "노원구", "은평구",
  "서대문구", "마포구", "양천구", "강서구", "구로구", "금천구", "영등포구", "동작구", "관악구", "서초구", "강남구",
  "송파구", "강동구",
]);

async function fetchRange(start, end) {
  const url = `http://openapi.seoul.go.kr:8088/${SEOUL_OPENAPI_KEY}/json/${SERVICE}/${start}/${end}/`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url);
      const json = await res.json().catch(() => {
        throw new Error(`JSON이 아닌 응답 (HTTP ${res.status})`);
      });
      const body = json[SERVICE];
      if (!body) throw new Error(`${json.RESULT?.CODE ?? "?"} ${json.RESULT?.MESSAGE ?? "응답 없음"}`);
      if (body.RESULT.CODE !== "INFO-000") throw new Error(`${body.RESULT.CODE} ${body.RESULT.MESSAGE}`);
      return body;
    } catch (err) {
      if (attempt >= 3) throw err;
      await new Promise((r) => setTimeout(r, 1000 * attempt));
    }
  }
}

// 서울 서비스 분류 → 서로서로 분류
function categoryOf(r) {
  switch (r.DIV) {
    case "체육시설":
      return "sports";
    case "교육":
      return "education";
    case "문화행사":
      return "culture";
    case "시설대관":
      if (["강당", "강의실"].includes(r.MINCLASSNM)) return "lecture";
      if (["회의실", "다목적실", "주민공유공간", "청년공간"].includes(r.MINCLASSNM)) return "meeting";
      if (r.MINCLASSNM === "민원 등 기타") return "other";
      return "culture"; // 공연장·전시실·광장·녹화장소·캠핑장
    default:
      return "other"; // 진료 등
  }
}

// "2026-12-31 17:00:00.0" (한국 시간) → ISO
const toKstIso = (s) => (s && /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}/.test(s) ? `${s.slice(0, 19).replace(" ", "T")}+09:00` : null);
const toDate = (s) => (s && /^\d{4}-\d{2}-\d{2}/.test(s) ? s.slice(0, 10) : null);
// 이름·주소에 섞여 오는 HTML 기호(&middot; &amp; &#183; 등)를 글자로 바꾼다
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", bull: "•", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", times: "×", sim: "∼" };
const decodeEntities = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(parseInt(e.slice(e[1].toLowerCase() === "x" ? 2 : 1), e[1].toLowerCase() === "x" ? 16 : 10)) : ENTITIES[e.toLowerCase()] ?? m);
const text = (s) => (typeof s === "string" && s.trim() ? decodeEntities(s).trim() || null : null);

function toNumber(v) {
  const n = parseFloat(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

// HTML 기호(&lt; &nbsp; 등)와 태그를 걷어 낸 글 (AI가 읽기 좋게)
// 기호를 먼저 풀고, 영문 태그 모양(<p>, </div> 등)만 지운다. <양말목, 평화의 꽃이 되다> 같은 본문 꺾쇠는 남긴다
function cleanText(s) {
  return s
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, "&")
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, "\n")
    .replace(/<\/?[a-z][a-z0-9]*\b[^>]*>/gi, "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

// 상세 설명: 모든 서비스에 반복되는 이용 안내(1·2번)를 빼고 '3. 상세내용'부터 저장 (화면에는 안 보이고 AI 검색이 쓴다)
function description(s) {
  if (!s) return null;
  const i = s.indexOf("3. 상세내용");
  const body = cleanText(i >= 0 ? s.slice(i + "3. 상세내용".length) : s);
  return body ? body.slice(0, 4000) : null;
}

// 서울 밖(서울시가 운영하는 캠핑장 등)은 DB에 있는 시군구로 시도를 찾는다
const sidoCache = new Map();
async function sidoOf(area) {
  if (!area) return null;
  if (SEOUL_GU.has(area)) return "서울특별시";
  if (!sidoCache.has(area)) {
    const { data } = await supabase.from("resources").select("sido").eq("sigungu", area).not("sido", "is", null).limit(50);
    const found = [...new Set((data ?? []).map((d) => d.sido))];
    sidoCache.set(area, found.length === 1 ? found[0] : null); // 같은 이름이 여러 시도에 있으면 모름
  }
  return sidoCache.get(area);
}

async function toRow(r) {
  const area = text(r.AREANM);
  const sido = await sidoOf(area);
  let lat = toNumber(r.Y);
  let lng = toNumber(r.X);
  if (!(lat > 32 && lat < 39.5 && lng > 124 && lng < 132)) lat = lng = null;
  const { DTLCONT, ...raw } = r;
  return {
    external_id: r.SVCID,
    category: categoryOf(r),
    class_name: [text(r.MAXCLASSNM), text(r.MINCLASSNM)].filter(Boolean).join(" > ") || null,
    name: text(r.SVCNM) ?? "(이름 없음)",
    address: [sido, area].filter(Boolean).join(" ") || null,
    address_detail: text(r.PLACENM),
    sido,
    sigungu: sido === "세종특별자치시" ? sido : area,
    lat,
    lng,
    booking_url: text(r.SVCURL)?.replace(/&amp;/g, "&") ?? null,
    image_url: text(r.IMGURL),
    provider: null,
    fee: text(r.PAYATNM),
    is_free: r.PAYATNM === "무료" ? true : r.PAYATNM === "유료" ? false : null,
    open_hours: r.V_MIN && r.V_MAX ? `${r.V_MIN}~${r.V_MAX}` : null,
    target: text(r.USETGTINFO),
    apply_method: null,
    contact: text(r.TELNO),
    description: description(DTLCONT),
    capacity: null,
    apply_status: text(r.SVCSTATNM),
    bookable: r.SVCSTATNM === "접수중",
    apply_start_at: toKstIso(r.RCPTBGNDT),
    apply_end_at: toKstIso(r.RCPTENDDT),
    use_start_date: toDate(r.SVCOPNBGNDT),
    use_end_date: toDate(r.SVCOPNENDDT),
    data_source: "서울시 공공서비스예약 정보",
    data_date: null,
    raw,
  };
}

const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
// DB 시각과 이 컴퓨터 시각이 조금 달라도 이번에 저장한 자원을 지우지 않도록 여유를 둔다
const startedAt = new Date(Date.now() - 10 * 60 * 1000).toISOString();
const rows = [];

try {
  const first = await fetchRange(1, PAGE);
  const total = first.list_total_count;
  const items = [...first.row];
  for (let start = PAGE + 1; start <= total; start += PAGE) {
    items.push(...(await fetchRange(start, Math.min(start + PAGE - 1, total))).row);
  }
  console.log(`[서울시 공공서비스예약] ${items.length}/${total}건 받음`);

  const byId = new Map();
  for (const r of items) if (r.SVCID) byId.set(r.SVCID, r);
  for (const r of byId.values()) rows.push(await toRow(r));

  let done = 0;
  for (let i = 0; i < rows.length; i += BATCH) {
    const { error } = await supabase.rpc("upsert_resources", {
      p_token: SYNC_TOKEN,
      p_source: "seoul",
      p_rows: rows.slice(i, i + BATCH),
    });
    if (error) throw new Error(`DB 저장 실패: ${error.message}`);
    done += Math.min(BATCH, rows.length - i);
    process.stdout.write(`\r  ${done}/${rows.length}`);
  }
  console.log();

  // 목록을 끝까지 받았을 때만 내려간 서비스를 지운다
  if (items.length === total) {
    const { data: removed, error } = await supabase.rpc("finish_sync", {
      p_token: SYNC_TOKEN,
      p_source: "seoul",
      p_started_at: startedAt,
      p_upserted: rows.length,
    });
    if (error) throw new Error(`마무리 실패: ${error.message}`);
    console.log(`  서울시가 내린 서비스 ${removed}건 삭제`);
  } else {
    console.log("  목록을 다 받지 못해 삭제는 건너뜀");
    await logSyncRun(supabase, { source: "seoul", startedAt, upserted: rows.length, status: "success", note: `목록 일부만 받음 (${items.length}/${total})` });
  }
} catch (err) {
  await logSyncRun(supabase, { source: "seoul", startedAt, upserted: rows.length, status: "failed", error: err });
  throw err;
}

const status = {};
for (const r of rows) status[r.apply_status ?? "-"] = (status[r.apply_status ?? "-"] ?? 0) + 1;
console.log("  접수 상태:", Object.entries(status).map(([k, v]) => `${k} ${v}`).join(", "));
console.log("동기화 완료");
