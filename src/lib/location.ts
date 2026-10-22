import type { UserLocation } from "./types";

function getGpsLocation(): Promise<UserLocation> {
  return new Promise((resolve, reject) => {
    if (!("geolocation" in navigator)) return reject(new Error("unsupported"));
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude, method: "gps" }),
      reject,
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 5 * 60 * 1000 },
    );
  });
}

async function getIpLocation(): Promise<UserLocation> {
  const res = await fetch("/api/ip-location");
  if (!res.ok) throw new Error("ip location failed");
  const data = await res.json();
  return { lat: data.lat, lng: data.lng, method: "ip", label: data.label };
}

// 브라우저 위치 권한(GPS)을 먼저 요청하고, 거부·실패하면 IP 기반 대략 위치로 대체한다
export async function locateUser(): Promise<UserLocation | null> {
  try {
    return await getGpsLocation();
  } catch {
    try {
      return await getIpLocation();
    } catch {
      return null;
    }
  }
}
