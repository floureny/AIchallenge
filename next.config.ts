import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  cacheComponents: true,
  partialPrefetching: true,
  // 모음터 등록·조회를 합치면서 옮긴 주소 (관리자 접수함 포함)
  redirects() {
    return [
      { source: "/gather/donate", destination: "/gather/new/personal", permanent: true },
      { source: "/gather/donate/status", destination: "/gather/status", permanent: true },
      // 관리자: 기관 신청·기부·개인 물품 접수함을 모음터 접수함 하나로 합쳤다
      { source: "/admin/applications", destination: "/admin/gather?kind=org", permanent: false },
      { source: "/admin/applications/:id", destination: "/admin/gather/org/:id", permanent: false },
      { source: "/admin/baby/donations", destination: "/admin/gather?mid=goods&sub=baby&kind=donation", permanent: false },
      { source: "/admin/baby/goods", destination: "/admin/gather?mid=goods&kind=goods", permanent: false },
    ];
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
