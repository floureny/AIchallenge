// 공유누리 OpenAPI → Supabase 동기화
// 실행: npm run sync            (전체 — 끝나면 공유누리 목록에서 빠진 자원을 숨긴다)
//       npm run sync -- parking (특정 분류만)
//       npm run sync -- classes (자원분류목록 → resource_classes, 공유누리 승인 필요)

import { createClient } from "@supabase/supabase-js";
import { eshareFetch, NotAuthorizedError } from "./lib/eshare.mjs";
import { parseRegion } from "./lib/region.mjs";
import { logSyncRun } from "./lib/sync-log.mjs";

const { ESHARE_API_KEY, SYNC_TOKEN, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } =
  process.env;

if (!ESHARE_API_KEY || !SYNC_TOKEN || !NEXT_PUBLIC_SUPABASE_URL || !NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY) {
  console.error(".env.local에 ESHARE_API_KEY, SYNC_TOKEN, Supabase URL·키가 있어야 합니다.");
  process.exit(1);
}

// 세부 분류를 먼저 넣고(overwrite), 상위 분류 010000은 나머지 시설만 'culture'로 채운다.
const TARGETS = [
  { code: "010100", category: "meeting", overwrite: true },
  { code: "010200", category: "lecture", overwrite: true },
  { code: "010500", category: "sports", overwrite: true },
  { code: "010700", category: "parking", overwrite: true },
  { code: "010000", category: "culture", overwrite: false },
  { code: "020000", category: "goods", overwrite: true },
  { code: "040000", category: "education", overwrite: true },
  // 030000 연구·실험장비(약 7.7만 건)는 생활 공유자원이 아니어서 제외
];

// 이름·주소에 섞여 오는 HTML 기호(&middot; &amp; &#183; 등)를 글자로 바꾼다
const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", bull: "•", hellip: "…",
  lsquo: "‘", rsquo: "’", ldquo: "“", rdquo: "”", ndash: "–", mdash: "—", times: "×", sim: "∼" };
const decodeEntities = (s) =>
  s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) =>
    e[0] === "#" ? String.fromCodePoint(parseInt(e.slice(e[1].toLowerCase() === "x" ? 2 : 1), e[1].toLowerCase() === "x" ? 16 : 10)) : ENTITIES[e.toLowerCase()] ?? m);
// 예약·이미지 주소: 앞뒤 공백·탭과 HTML 기호(&amp;)를 정리 (DB의 private.clean_url과 같다)
const cleanUrl = (s) => (typeof s === "string" ? s.trim().replace(/&amp;/g, "&") || null : null);

function toNumber(v) {
  const n = typeof v === "number" ? v : parseFloat(v);
  return Number.isFinite(n) && n !== 0 ? n : null;
}

function toRow(item, category) {
  const { sido, sigungu } = parseRegion(item.addr);
  let lat = toNumber(item.lat);
  let lng = toNumber(item.lot);
  // 위경도가 뒤바뀐 데이터 보정 (한국: 위도 33~39, 경도 124~132)
  if (lat && lng && lat > 100 && lng < 50) [lat, lng] = [lng, lat];
  return {
    external_id: item.rsrcNo,
    category,
    name: decodeEntities(item.rsrcNm ?? "").trim() || "(이름 없음)",
    zip: item.zip ?? null,
    address: item.addr ? decodeEntities(item.addr) : null,
    address_detail: item.daddr ? decodeEntities(item.daddr) : null,
    sido,
    sigungu,
    lat,
    lng,
    booking_url: cleanUrl(item.instUrlAddr),
    image_url: cleanUrl(item.imgFileUrlAddr),
    raw: item,
  };
}

const fetchPage = (code, pageNo, numOfRows = 100) => eshareFetch(`rsrc/list/${code}`, { pageNo, numOfRows });

const supabase = createClient(NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY);
const only = process.argv[2];

// 자원분류목록 (rsrc/class/list) → resource_classes
async function syncClasses() {
  let first;
  try {
    first = await eshareFetch("rsrc/class/list", { pageNo: "1", numOfRows: "100" });
  } catch (err) {
    if (err instanceof NotAuthorizedError) {
      console.log("[자원분류목록] 아직 승인되지 않아 건너뜀 — 승인 후 `npm run sync -- classes` 실행");
      return;
    }
    throw err;
  }
  const total = first.resultCount ?? first.data?.length ?? 0;
  const pages = Math.max(1, Math.ceil(total / 100));
  const items = [...(first.data ?? [])];
  for (let p = 2; p <= pages; p++) {
    items.push(...((await eshareFetch("rsrc/class/list", { pageNo: String(p), numOfRows: "100" })).data ?? []));
  }
  const rows = items
    .filter((c) => c.rsrcClsCd)
    .map((c) => ({
      code: c.rsrcClsCd,
      name: (c.rsrcClsNm ?? "").trim() || c.rsrcClsCd,
      parent_code: c.upRsrcClsCd || null,
      definition: c.rsrcClsDfin || null,
      type_cd1: c.rsrcTypeCd1 ?? null,
      type_cd2: c.rsrcTypeCd2 ?? null,
      type_cd3: c.rsrcTypeCd3 ?? null,
      use_yn: c.useYn !== "N",
      raw: c,
    }));
  const { error } = await supabase.rpc("sync_resource_classes", { p_token: SYNC_TOKEN, p_rows: rows });
  if (error) throw new Error(`DB 저장 실패: ${error.message}`);
  console.log(`[자원분류목록] ${rows.length}건 저장`);
}

const startedAt = new Date().toISOString();
let upserted = 0;
const seen = new Set(); // 이번에 받은 자원 번호 (분류가 겹치는 문화·숙박 상위 분류 포함, 중복 제외)
let complete = true; // 모든 분류를 끝까지 받았는지
try {
  if (!only || only === "classes") await syncClasses();

  for (const target of TARGETS) {
    if (only === "classes") break;
    if (only && only !== target.category && only !== target.code) continue;

    const first = await fetchPage(target.code, 1);
    const pages = Math.ceil(first.resultCount / 100);
    console.log(`[${target.code} ${target.category}] ${first.resultCount}건, ${pages}페이지`);

    let done = 0;
    const CONCURRENCY = 2; // 공유누리 서버가 연결을 끊지 않게 동시 요청을 줄인다
    for (let start = 1; start <= pages; start += CONCURRENCY) {
      const pageNos = [];
      for (let p = start; p < start + CONCURRENCY && p <= pages; p++) pageNos.push(p);
      // 다시 시도해도 안 되는 쪽은 건너뛰고 계속한다 (받은 수가 95% 미만이면 아래에서 '빠진 자원 숨김'을 하지 않음)
      const results = (
        await Promise.all(
          pageNos.map((p) =>
            p === 1
              ? first
              : fetchPage(target.code, p).catch((err) => {
                  console.warn(`\n  ⚠ ${target.code} ${p}쪽 건너뜀: ${err.message}`);
                  return null;
                }),
          ),
        )
      ).filter(Boolean);

      // 같은 배치 안 중복 rsrcNo 제거 (ON CONFLICT 오류 방지)
      const byId = new Map();
      for (const r of results) for (const item of r.data ?? []) if (item.rsrcNo) byId.set(item.rsrcNo, toRow(item, target.category));
      for (const id of byId.keys()) seen.add(id);
      const rows = [...byId.values()];

      // 50건씩 저장 (검색 표·품질 점수 계산이 함께 돌아 한 번에 많이 보내면 공개 키 3초 제한에 걸린다), 시간 초과는 3번까지 다시
      for (let i = 0; i < rows.length; i += 50) {
        const chunk = rows.slice(i, i + 50);
        for (let attempt = 1; ; attempt++) {
          const { error } = await supabase.rpc("sync_eshare_batch", { p_token: SYNC_TOKEN, p_rows: chunk, p_overwrite: target.overwrite });
          if (!error) break;
          if (error.code !== "57014" || attempt >= 3) throw new Error(`DB 저장 실패: ${error.message}`);
          await new Promise((r) => setTimeout(r, 2000 * attempt));
        }
      }
      done += rows.length;
      upserted += rows.length;
      process.stdout.write(`\r  ${done}/${first.resultCount}`);
    }
    console.log();
    if (done < first.resultCount * 0.95) {
      complete = false;
      console.warn(`  ⚠ ${target.code}: ${done}/${first.resultCount}건만 받음 — 이번에는 빠진 자원을 숨기지 않음`);
    }
  }

  // 전체 동기화를 끝까지 마쳤을 때만: 이번 목록에 없던 공유누리 자원 숨김 (삭제·종료된 자원)
  if (!only && complete) {
    // 한 번에 2,000건씩 (많이 숨기면 3초 제한에 걸린다), 더 숨길 게 없을 때까지
    let hidden = 0;
    for (;;) {
      const { data, error } = await supabase.rpc("sync_eshare_prune", { p_token: SYNC_TOKEN, p_started_at: startedAt, p_seen: seen.size, p_limit: 2000 });
      if (error) throw new Error(`숨김 처리 실패: ${error.message}`);
      if (data.skipped) {
        console.log(`[정리] 건너뜀 — ${data.reason} (받음 ${data.seen})`);
        break;
      }
      hidden += data.hidden;
      if (data.hidden === 0) break;
    }
    console.log(`[정리] 공유누리 목록에서 빠진 ${hidden}건 숨김 (이번에 받은 자원 ${seen.size}건)`);
  }
} catch (err) {
  await logSyncRun(supabase, { source: "eshare", startedAt, upserted, status: "failed", error: err, note: only ? `일부만: ${only}` : null });
  throw err;
}

await logSyncRun(supabase, { source: "eshare", startedAt, upserted, status: "success", note: only ? `일부만: ${only}` : null });
console.log("동기화 완료");
