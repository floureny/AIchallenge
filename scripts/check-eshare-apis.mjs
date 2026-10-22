// 공유누리 API 승인 상태 확인
// 실행: npm run check-apis
// 새로 승인된 API가 있는지 볼 때 쓴다. '권한 없음'이던 API가 '정상'으로 바뀌면 승인된 것.

import { ESHARE_APIS, eshareFetch, NotAuthorizedError } from "./lib/eshare.mjs";

if (!process.env.ESHARE_API_KEY) {
  console.error(".env.local에 ESHARE_API_KEY가 있어야 합니다.");
  process.exit(1);
}

console.log("공유누리 OpenAPI 권한 확인\n");
for (const api of ESHARE_APIS) {
  let status;
  try {
    const json = await eshareFetch(api.path, api.body ?? { pageNo: 1, numOfRows: 1 });
    status = `✅ 정상${json.resultCount != null ? ` (${json.resultCount.toLocaleString()}건)` : ""}`;
  } catch (err) {
    status = err instanceof NotAuthorizedError ? "⛔ 권한 없음 (승인 대기·미신청)" : `⚠️ 오류: ${err.message}`;
  }
  console.log(`${String(api.svcNo).padStart(2)}. ${api.name.padEnd(18, " ")} ${status}${api.used ? `  → ${api.used}` : ""}`);
}
