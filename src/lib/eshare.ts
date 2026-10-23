// 공유누리 OpenAPI 실시간 조회 (서버 전용). 수집 스크립트용은 scripts/lib/eshare.mjs
// 공유누리는 GET이 아니라 POST + JSON 본문으로만 응답한다.

export type EshareDetail = {
  rsrcNo: string;
  rsrcNm: string;
  rsrcClsNm?: string;
  rsrcInstNm?: string; // 운영기관
  usePsblYn?: "Y" | "N"; // 현재 신청(사용) 가능 여부
  freeYn?: "Y" | "N";
  rsrcIntr?: string; // 소개 HTML (운영시간·요금·신청기간이 여기 적혀 있음)
  atpn?: string; // 유의사항 HTML
  updYmd?: string;
  instUrlAddr?: string;
};

// 소개글 HTML → 읽을 수 있는 글
export function htmlToText(html: string | undefined) {
  if (!html) return "";
  return html
    .replace(/<br\s*\/?>|<\/p>|<\/div>|<\/li>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

export async function fetchEshareDetails(rsrcNos: string[]): Promise<EshareDetail[]> {
  if (!rsrcNos.length || !process.env.ESHARE_API_KEY) return [];
  const res = await fetch(`https://www.eshare.go.kr/eshare-openapi/rsrc/detail/${process.env.ESHARE_API_KEY}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ rsrcNoList: rsrcNos }),
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  const json = await res.json();
  if (json.resultCode !== "OK") throw new Error(`공유누리 상세 조회 실패: ${json.resultCode}`);
  return (json.data ?? []) as EshareDetail[];
}
