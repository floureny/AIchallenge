// GPS를 쓸 수 없을 때 IP로 대략적인 위치(시·구 수준)를 알려 준다.
// 위치는 응답으로만 돌려주고 저장하지 않는다.

// IP 위치의 지역 이름은 영문(Daegu 등)으로 오므로 한글 시도 이름으로 바꾼다.
// ISO 3166-2:KR 시도 코드 → 이름
const REGION_KO: Record<string, string> = {
  "11": "서울", "26": "부산", "27": "대구", "28": "인천", "29": "광주", "30": "대전", "31": "울산", "50": "세종",
  "41": "경기", "42": "강원", "51": "강원", "43": "충북", "44": "충남", "45": "전북", "52": "전북",
  "46": "전남", "47": "경북", "48": "경남", "49": "제주",
};
const CITY_KO: Record<string, string> = {
  seoul: "서울", busan: "부산", daegu: "대구", incheon: "인천", gwangju: "광주", daejeon: "대전", ulsan: "울산",
  sejong: "세종", suwon: "수원", seongnam: "성남", goyang: "고양", yongin: "용인", bucheon: "부천", ansan: "안산",
  anyang: "안양", hwaseong: "화성", cheongju: "청주", cheonan: "천안", jeonju: "전주", changwon: "창원",
  pohang: "포항", jeju: "제주", gimhae: "김해", gumi: "구미", wonju: "원주", chuncheon: "춘천",
};
function koreanLabel(city: string | null | undefined, region: string | null | undefined) {
  const c = (city ?? "").toLowerCase().replace(/[-\s]?(si|gun|gu)$/, "").replace(/\s+/g, "");
  if (CITY_KO[c]) return CITY_KO[c];
  if (/[가-힣]/.test(city ?? "")) return city ?? "";
  return REGION_KO[(region ?? "").replace(/^KR-/, "")] ?? ""; // 모르는 영문 이름은 쓰지 않는다
}

const PRIVATE_IP = /^(::1|::ffff:127\.|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|fc|fd)/;

export async function GET(request: Request) {
  const h = request.headers;

  // Vercel에 배포하면 플랫폼이 넣어 주는 위치 헤더를 쓴다
  const vLat = h.get("x-vercel-ip-latitude");
  const vLng = h.get("x-vercel-ip-longitude");
  if (vLat && vLng) {
    return Response.json({
      lat: Number(vLat),
      lng: Number(vLng),
      label: koreanLabel(decodeURIComponent(h.get("x-vercel-ip-city") ?? ""), h.get("x-vercel-ip-country-region")),
    });
  }

  // 로컬 개발 중에는 서버 IP = 사용자 IP 이므로 ipapi.co가 접속 IP를 직접 판단하게 한다
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const path = ip && !PRIVATE_IP.test(ip) ? `${ip}/json/` : "json/";

  try {
    const res = await fetch(`https://ipapi.co/${path}`, {
      headers: { "User-Agent": "seorosero-prototype" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    const data = await res.json();
    if (typeof data.latitude !== "number" || data.country_code !== "KR") {
      return Response.json({ error: "위치를 확인할 수 없습니다." }, { status: 404 });
    }
    return Response.json({ lat: data.latitude, lng: data.longitude, label: koreanLabel(data.city, data.region_code) });
  } catch {
    return Response.json({ error: "위치 서비스에 연결할 수 없습니다." }, { status: 502 });
  }
}
