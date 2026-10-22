"use client";

// Leaflet을 직접 다룬다 (react-leaflet 미사용).
// Next.js 16(cacheComponents)은 페이지를 떠날 때 화면을 숨겨 두고 effect만 정리했다가 돌아오면 다시 실행한다.
// 같은 DOM에 지도를 다시 만들면 "Map container is being reused" 오류가 나므로, 실행될 때마다 새 컨테이너를 만든다.

import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useCallback, useEffect, useRef } from "react";
import { categoryOf } from "@/lib/categories";
import type { Resource, UserLocation } from "@/lib/types";

const KOREA_CENTER: L.LatLngTuple = [36.35, 127.8];

type Props = {
  items: Resource[];
  selected: Resource | null;
  onSelect: (r: Resource) => void;
  user: UserLocation | null;
  radiusKm: number | null; // 내 주변 검색 반경 (아니면 null)
};

// 데이터(자원 이름 등)를 HTML로 해석하지 않도록 textContent로 만든다
function popupContent(title: string, sub?: string | null) {
  const el = document.createElement("div");
  const strong = document.createElement("strong");
  strong.textContent = title;
  el.appendChild(strong);
  if (sub) {
    el.appendChild(document.createElement("br"));
    el.appendChild(document.createTextNode(sub));
  }
  return el;
}

export default function ResourceMap({ items, selected, onSelect, user, radiusKm }: Props) {
  const hostRef = useRef<HTMLDivElement>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markersRef = useRef<L.LayerGroup | null>(null);
  const userLayerRef = useRef<L.LayerGroup | null>(null);
  const onSelectRef = useRef(onSelect);
  // 지도가 숨어 있어(크기 0) 바로 못 한 화면 맞추기를 보관했다가 보이면 실행
  const pendingViewRef = useRef<((map: L.Map) => void) | null>(null);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const applyView = useCallback((fn: (map: L.Map) => void) => {
    const map = mapRef.current;
    if (!map) return;
    const size = map.getSize();
    if (size.x === 0 || size.y === 0) {
      pendingViewRef.current = fn;
      return;
    }
    pendingViewRef.current = null;
    fn(map);
  }, []);

  // 1) 지도 만들기 / 정리
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const el = document.createElement("div");
    el.style.cssText = "position:absolute;inset:0;";
    host.appendChild(el);

    const map = L.map(el, { center: KOREA_CENTER, zoom: 7, scrollWheelZoom: true });
    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    markersRef.current = L.layerGroup().addTo(map);
    userLayerRef.current = L.layerGroup().addTo(map);
    mapRef.current = map;

    // 목록↔지도 전환 등으로 크기가 바뀌면 다시 계산하고, 미뤄 둔 화면 맞추기를 실행
    const observer = new ResizeObserver(() => {
      map.invalidateSize();
      const size = map.getSize();
      if (pendingViewRef.current && size.x > 0 && size.y > 0) {
        const fn = pendingViewRef.current;
        pendingViewRef.current = null;
        fn(map);
      }
    });
    observer.observe(el);

    return () => {
      observer.disconnect();
      map.remove();
      el.remove();
      mapRef.current = null;
      markersRef.current = null;
      userLayerRef.current = null;
    };
  }, []);

  // 2) 자원 핀
  useEffect(() => {
    const layer = markersRef.current;
    if (!layer) return;
    layer.clearLayers();
    for (const r of items) {
      if (r.lat == null || r.lng == null || !Number.isFinite(r.lat) || !Number.isFinite(r.lng)) continue;
      const isSelected = selected?.id === r.id;
      L.circleMarker([r.lat, r.lng], {
        radius: isSelected ? 11 : 7,
        color: "#fff",
        weight: 2,
        fillColor: categoryOf(r.category).color,
        fillOpacity: r.source === "private" ? 1 : 0.85,
        dashArray: r.source === "private" ? "3" : undefined,
      })
        .bindPopup(popupContent(r.name, r.address))
        .on("click", () => onSelectRef.current(r))
        .addTo(layer);
    }
  }, [items, selected]);

  // 3) 내 위치·검색 반경
  useEffect(() => {
    const layer = userLayerRef.current;
    if (!layer) return;
    layer.clearLayers();
    if (!user || !Number.isFinite(user.lat) || !Number.isFinite(user.lng)) return;
    if (radiusKm) {
      L.circle([user.lat, user.lng], {
        radius: radiusKm * 1000,
        color: "#256ef4",
        weight: 1,
        fillOpacity: 0.04,
        dashArray: "6",
      }).addTo(layer);
    }
    L.circleMarker([user.lat, user.lng], { radius: 8, color: "#fff", weight: 3, fillColor: "#de3412", fillOpacity: 1 })
      .bindPopup(popupContent(user.method === "gps" ? "내 위치" : `대략적 위치 (IP${user.label ? ` · ${user.label}` : ""})`))
      .addTo(layer);
  }, [user, radiusKm]);

  // 4) 결과에 맞게 화면 맞추기
  useEffect(() => {
    applyView((map) => {
      if (user && radiusKm && Number.isFinite(user.lat)) {
        map.fitBounds(L.latLng(user.lat, user.lng).toBounds(radiusKm * 2000), { padding: [10, 10] });
        return;
      }
      const points = items
        .filter((r) => r.lat != null && r.lng != null && Number.isFinite(r.lat) && Number.isFinite(r.lng))
        .map((r) => [r.lat!, r.lng!] as L.LatLngTuple);
      if (points.length === 0) map.setView(KOREA_CENTER, 7);
      else if (points.length === 1) map.setView(points[0], 15);
      else map.fitBounds(points, { padding: [30, 30], maxZoom: 15 });
    });
  }, [applyView, items, user, radiusKm]);

  // 5) 선택한 자원으로 이동
  useEffect(() => {
    if (selected?.lat == null || selected.lng == null) return;
    const target: L.LatLngTuple = [selected.lat, selected.lng];
    applyView((map) => map.flyTo(target, 16, { duration: 0.6 }));
  }, [applyView, selected]);

  return <div ref={hostRef} className="relative h-full w-full" />;
}
