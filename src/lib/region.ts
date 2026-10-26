// 주소 첫 단어 → 표준 시도명, 둘째 단어 → 시군구 (scripts/lib/region.mjs와 같게 유지)
// 2026년 광주광역시·전라남도는 '전남광주통합특별시'로 통합되었다.

const SIDO_ALIASES: Record<string, string[]> = {
  서울특별시: ["서울", "서울시", "서울특별시"],
  부산광역시: ["부산", "부산시", "부산광역시"],
  대구광역시: ["대구", "대구시", "대구광역시"],
  인천광역시: ["인천", "인천시", "인천광역시"],
  대전광역시: ["대전", "대전시", "대전광역시"],
  울산광역시: ["울산", "울산시", "울산광역시"],
  세종특별자치시: ["세종", "세종시", "세종특별자치시"],
  경기도: ["경기", "경기도"],
  강원특별자치도: ["강원", "강원도", "강원특별자치도"],
  충청북도: ["충북", "충청북도"],
  충청남도: ["충남", "충청남도"],
  전북특별자치도: ["전북", "전라북도", "전북특별자치도"],
  전남광주통합특별시: ["전남", "전라남도", "광주", "광주시", "광주광역시", "전남광주통합특별시"],
  경상북도: ["경북", "경상북도"],
  경상남도: ["경남", "경상남도"],
  제주특별자치도: ["제주", "제주도", "제주특별자치도"],
};

const ALIAS_TO_SIDO = Object.fromEntries(Object.entries(SIDO_ALIASES).flatMap(([sido, aliases]) => aliases.map((a) => [a, sido])));

export const normalizeSido = (token: string | undefined) => (token ? (ALIAS_TO_SIDO[token] ?? null) : null);

export function parseRegion(addr: string | null | undefined): { sido: string | null; sigungu: string | null } {
  const tokens = (addr ?? "").trim().split(/\s+/);
  const sido = normalizeSido(tokens[0]);
  if (!sido) return { sido: null, sigungu: null };
  if (sido === "세종특별자치시") return { sido, sigungu: "세종특별자치시" };
  return { sido, sigungu: /[시군구]$/.test(tokens[1] ?? "") ? tokens[1] : null };
}
