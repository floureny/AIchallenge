// GPS를 쓸 수 없을 때 IP로 대략적인 위치(시·구 수준)를 알려 준다.
// 위치는 응답으로만 돌려주고 저장하지 않는다.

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
      label: decodeURIComponent(h.get("x-vercel-ip-city") ?? ""),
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
    return Response.json({ lat: data.latitude, lng: data.longitude, label: data.city ?? "" });
  } catch {
    return Response.json({ error: "위치 서비스에 연결할 수 없습니다." }, { status: 502 });
  }
}
