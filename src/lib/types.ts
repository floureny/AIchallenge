export type Category =
  | "meeting"
  | "lecture"
  | "sports"
  | "parking"
  | "culture"
  | "goods"
  | "education"
  | "other";

export type Source = "eshare" | "seoul" | "opendata" | "private" | "local"; // local: 지자체가 직접 등록 (육아용품 모음터 등)

export type Resource = {
  id: string;
  sub?: string | null; // 물품 소분류 (find_resources가 함께 준다)
  source: Source;
  external_id: string | null;
  category: Category;
  name: string;
  address: string | null;
  address_detail: string | null;
  sido: string | null;
  sigungu: string | null;
  lat: number | null;
  lng: number | null;
  booking_url: string | null;
  image_url: string | null;
  provider: string | null;
  fee: string | null;
  open_hours: string | null;
  target: string | null;
  apply_method: string | null;
  contact: string | null;
  description: string | null;
  capacity: number | null; // 수량·주차면수
  data_source: string | null; // 원본 데이터셋 이름
  data_date: string | null; // 원본 자료 기준일
  class_name: string | null; // 세부 분류 (예: 체육시설 > 테니스장)
  is_free: boolean | null;
  // 예약 정보 (서울시 공공서비스예약 등 제공하는 출처만)
  apply_status: string | null; // 접수중·예약마감·접수종료·안내중·예약일시중지
  bookable: boolean | null;
  apply_start_at: string | null;
  apply_end_at: string | null;
  use_start_date: string | null;
  use_end_date: string | null;
  synced_at: string | null;
  updated_at: string;
  distance_km?: number; // 내 주변 검색일 때만
};

export type UserLocation = {
  lat: number;
  lng: number;
  method: "gps" | "ip";
  label?: string; // IP 위치일 때 도시명
};

export type SearchParams = {
  keyword?: string;
  category?: Category;
  categoryIn?: Category[]; // 중분류 전체 (예: 공간 = 회의실·강의실·체육시설…)
  sub?: string; // 물품 소분류 (baby·clothes·books·tools·camping·other)
  sido?: string;
  sigungu?: string;
  source?: Source;
  near?: { lat: number; lng: number; radiusKm: number };
};
