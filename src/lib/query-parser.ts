// 자연어 질문 → 검색 조건
// 시제품 1차는 규칙 기반이다. 나중에 LLM(도구 호출)으로 바꿀 때 이 함수만 교체하면 된다.

import { SIDO_LIST } from "./categories";
import type { Category, SearchParams } from "./types";

// 분류만 정하는 일반어
const CATEGORY_WORDS: Record<Category, string[]> = {
  parking: ["주차장", "주차", "차댈", "차 댈"],
  meeting: ["회의실", "회의", "세미나실", "세미나", "모임"],
  lecture: ["강의실", "강당", "교육장", "강연장"],
  sports: ["운동장", "체육관", "체육시설", "운동"],
  culture: ["공연장", "전시", "갤러리", "숙박", "숙소", "휴양림", "문화"],
  goods: ["물품", "공구", "장비", "빌릴", "대여"],
  education: ["강좌", "수업", "강습", "프로그램", "체험"],
  other: [],
};

// 분류를 정하면서 자원명 검색어로도 쓰는 구체어
const ITEM_WORDS: Record<string, Category> = {
  축구: "sports", 풋살: "sports", 테니스: "sports", 배드민턴: "sports", 농구: "sports",
  야구: "sports", 족구: "sports", 게이트볼: "sports", 수영: "sports", 탁구: "sports",
  캠핑: "culture", 공연: "culture", 미술관: "culture", 박물관: "culture",
  드릴: "goods", 텐트: "goods", 유모차: "goods", 카시트: "goods", 휠체어: "goods",
  노트북: "goods", 프로젝터: "goods", 빔: "goods", 우산: "goods", 사다리: "goods",
  공구: "goods", 보행기: "goods", 장난감: "goods", 정장: "goods", 책: "goods",
};

const STOP_WORDS = new Set([
  "알려줘", "알려", "주세요", "있어", "있나요", "있을까", "어디", "근처", "주변", "곳", "수", "좀",
  "찾아줘", "찾아", "예약", "하고", "싶어", "싶은데", "할", "있는", "가능한", "무료", "무료로",
  "이번", "주말", "오늘", "내일", "토요일", "일요일", "평일", "오후", "오전", "잠깐", "빌리고",
  "빌려줘", "쓸", "사용", "다음", "주", "우리", "동네", "가까운", "싼", "저렴한",
  "아기", "아이", "애기", "나", "저", "같이", "함께",
]);

const PARTICLES = ["에서", "으로", "에", "의", "을", "를", "이", "가", "은", "는", "도", "로", "랑", "하고"];

function stripParticle(token: string) {
  for (const p of PARTICLES) {
    if (token.endsWith(p) && token.length - p.length >= 2) return token.slice(0, -p.length);
  }
  return token;
}

const SIDO_SHORT: Record<string, string> = {
  서울: "서울특별시", 부산: "부산광역시", 대구: "대구광역시", 인천: "인천광역시",
  광주: "전남광주통합특별시", 대전: "대전광역시", 울산: "울산광역시", 세종: "세종특별자치시",
  경기: "경기도", 강원: "강원특별자치도", 충북: "충청북도", 충남: "충청남도",
  전북: "전북특별자치도", 전남: "전남광주통합특별시", 전라남: "전남광주통합특별시",
  경북: "경상북도", 경남: "경상남도", 제주: "제주특별자치도",
};

function matchSido(token: string) {
  if (SIDO_LIST.includes(token)) return token;
  const short = token.replace(/(특별시|광역시|특별자치시|특별자치도|시|도)$/, "");
  return SIDO_SHORT[short];
}

export type ParsedQuery = SearchParams & { free?: boolean };

export function parseQuery(text: string): ParsedQuery {
  const result: ParsedQuery = {};
  const keywords: string[] = [];
  const normalized = text.replace(/[?!.,~]/g, " ").trim();

  if (/무료|공짜/.test(normalized)) result.free = true;

  for (const [cat, words] of Object.entries(CATEGORY_WORDS) as [Category, string[]][]) {
    if (!result.category && words.some((w) => normalized.includes(w))) result.category = cat;
  }

  for (const raw of normalized.split(/\s+/)) {
    const token = stripParticle(raw);
    if (!token || STOP_WORDS.has(token)) continue;
    if (/\d/.test(token) && /(시|분|일|월|명|박)$/.test(token)) continue; // "2시", "3명" 같은 시간·인원 표현

    const sido = matchSido(token);
    if (sido && !result.sido) {
      result.sido = sido;
      continue;
    }
    if (/^[가-힣]{1,5}[시군구]$/.test(token) && !result.sigungu) {
      result.sigungu = token;
      continue;
    }
    if (/^[가-힣0-9]{1,6}[동읍면리]$/.test(token)) {
      keywords.push(token); // 동 이름은 주소 검색어로 사용
      continue;
    }

    const item = Object.keys(ITEM_WORDS).find((w) => token.includes(w));
    if (item) {
      result.category ??= ITEM_WORDS[item];
      keywords.push(item);
      continue;
    }

    const isCategoryWord = Object.values(CATEGORY_WORDS).some((ws) => ws.some((w) => token.includes(w)));
    if (!isCategoryWord && token.length >= 2) keywords.push(token);
  }

  if (keywords.length) result.keyword = keywords.join(" ");
  return result;
}
