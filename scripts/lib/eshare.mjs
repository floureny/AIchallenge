// 공유누리 OpenAPI 공통: 호출(POST + JSON 본문), API 목록

export class NotAuthorizedError extends Error {}

// 공유누리 OPEN API 목록 (svcNo: 공유누리 OPEN API 상세 페이지 번호)
// used: 이 프로젝트에서 DB로 가져오는 API
export const ESHARE_APIS = [
  { svcNo: 1, name: "공유자원 목록", path: "rsrc/list" },
  { svcNo: 2, name: "상세 공유자원 정보", path: "rsrc/detail", body: { rsrcNoList: ["GD18J4228608"] } },
  { svcNo: 3, name: "자원 관리기관 정보", path: "agency/list" },
  { svcNo: 4, name: "자원분류목록", path: "rsrc/class/list", used: "resource_classes (npm run sync -- classes)" },
  { svcNo: 5, name: "위치기관 목록", path: "agency/location/list" },
  { svcNo: 11, name: "공유자원 문화·숙박 목록", path: "rsrc/list/010000", used: "resources (culture)" },
  { svcNo: 12, name: "공유자원 회의실 목록", path: "rsrc/list/010100", used: "resources (meeting)" },
  { svcNo: 13, name: "공유자원 강의실·강당 목록", path: "rsrc/list/010200", used: "resources (lecture)" },
  { svcNo: 14, name: "공유자원 체육시설 목록", path: "rsrc/list/010500", used: "resources (sports)" },
  { svcNo: 15, name: "공유자원 주차장 목록", path: "rsrc/list/010700", used: "resources (parking)" },
  { svcNo: 16, name: "공유자원 물품 목록", path: "rsrc/list/020000", used: "resources (goods)" },
  { svcNo: 17, name: "공유자원 연구·실험장비 목록", path: "rsrc/list/030000" },
  { svcNo: 18, name: "공유자원 교육·강좌 목록", path: "rsrc/list/040000", used: "resources (education)" },
  { svcNo: 19, name: "자원 집합 목록", path: "rsrc/agg/list" },
  { svcNo: 20, name: "명절 무료 주차장 목록", path: "rsrc/holiPark/list", body: { work_year: "2026", holi_type: "추석" } },
  { svcNo: 28, name: "명절주차장 집계중 목록", path: "rsrc/holiPark/master" },
];

export async function eshareFetch(path, body = { pageNo: 1, numOfRows: 100 }) {
  const key = process.env.ESHARE_API_KEY;
  const url = `https://www.eshare.go.kr/eshare-openapi/${path}/${key}`;
  for (let attempt = 1; ; attempt++) {
    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(30_000), // 응답 없이 멈추는 경우 대비
      });
      const text = await res.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        throw new Error(`JSON이 아닌 응답 (HTTP ${res.status})`);
      }
      if (json.resultCode === "INVALID AUTHORIZED") {
        throw new NotAuthorizedError("인증키에 이 API 권한이 없습니다 (공유누리 승인 대기 또는 미신청)");
      }
      if (json.resultCode !== "OK") throw new Error(`${json.resultCode} ${json.resultMsg}`);
      return json;
    } catch (err) {
      // 공유누리 서버가 연결을 끊는 일이 있어(해외 IP·동시 요청) 2·4·8·16초 쉬며 5번까지 다시
      if (err instanceof NotAuthorizedError || attempt >= 5) throw err;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** (attempt - 1)));
    }
  }
}
