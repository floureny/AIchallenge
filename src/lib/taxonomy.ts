// 나눔터·모음터 공통 분류 (0023)
//   대분류 = 기능: 나눔터(찾기·빌리기) · 모음터(나누기·등록) · 내 신청·이용 조회
//   중분류 = 자원 유형: 공간 · 물품 · 교육·강좌   ← 나눔터와 모음터가 같다
//   소분류 = 세부 유형
// 공간·교육의 소분류는 resources.category, 물품의 소분류는 검색 표의 sub(=모음터 개인 물품 분류 code)다.
import type { Category } from "./types";
import { PERSONAL_CATEGORIES } from "./personal-items";

export type GroupKey = "space" | "goods" | "education";

export type SubItem = {
  key: string; // 소분류 키 (공간·교육: category, 물품: sub)
  label: string;
  icon: string;
  desc: string;
  category: Category; // 나눔터 검색 분류
  sub?: string; // 물품 소분류
};

export type Group = {
  key: GroupKey;
  label: string;
  icon: string;
  share: string; // 나눔터에서의 한 줄 설명 (찾기·빌리기)
  gather: string; // 모음터에서의 한 줄 설명 (나누기·등록)
  who: string; // 모음터에서 누가 등록하는지
  items: SubItem[];
};

const goodsDesc: Record<string, string> = {
  baby: "유모차·카시트·장난감",
  clothes: "교복·정장·아동복",
  books: "그림책·전집·학습서",
  tools: "전동드릴·사다리·생활용품",
  camping: "텐트·캠핑 의자·아이스박스",
  other: "그 밖의 물품",
};

export const TAXONOMY: Group[] = [
  {
    key: "space",
    label: "공간",
    icon: "🏢",
    share: "회의실·강당·체육시설·주차장을 빌려요",
    gather: "비어 있는 공간·주차장을 이웃에게 열어요",
    who: "기관·단체",
    items: [
      { key: "meeting", label: "회의실", icon: "💬", desc: "모임·회의", category: "meeting" },
      { key: "lecture", label: "강의실·강당", icon: "🎤", desc: "강연·행사", category: "lecture" },
      { key: "sports", label: "체육시설", icon: "⚽", desc: "운동장·체육관", category: "sports" },
      { key: "culture", label: "문화·숙박", icon: "🎭", desc: "공연장·야영장", category: "culture" },
      { key: "parking", label: "주차장", icon: "🅿️", desc: "공영·개방 주차", category: "parking" },
      { key: "other", label: "기타 공간", icon: "🏠", desc: "그 밖의 공간", category: "other" },
    ],
  },
  {
    key: "goods",
    label: "물품",
    icon: "📦",
    share: "필요한 물건을 빌리거나 나눔 받아요",
    gather: "안 쓰는 물건을 거점에 맡겨 이웃과 나눠요",
    who: "주민 누구나",
    items: PERSONAL_CATEGORIES.map((c) => ({
      key: c.code,
      label: c.label,
      icon: c.icon,
      desc: goodsDesc[c.code] ?? "",
      category: "goods" as Category,
      sub: c.code,
    })),
  },
  {
    key: "education",
    label: "교육·강좌",
    icon: "📚",
    share: "동네에서 열리는 강좌·프로그램을 찾아요",
    gather: "강좌·프로그램을 열어 이웃과 나눠요",
    who: "기관·단체",
    items: [{ key: "education", label: "교육·강좌", icon: "📚", desc: "강좌·체험 프로그램", category: "education" }],
  },
];

export const groupOf = (key: string | undefined) => TAXONOMY.find((g) => g.key === key);

// 중분류 전체를 찾을 때 넘길 분류 목록 (예: 공간 = 회의실·강의실·…)
export const groupCategories = (key: GroupKey) => [...new Set(groupOf(key)!.items.map((i) => i.category))];

// 분류(·소분류)가 어느 중분류·소분류인지
export function locate(category?: string, sub?: string): { group?: Group; item?: SubItem } {
  if (!category) return {};
  for (const g of TAXONOMY) {
    const item = g.items.find((i) => i.category === category && (category !== "goods" || i.sub === sub));
    if (item) return { group: g, item };
    if (category === "goods" && g.key === "goods") return { group: g };
  }
  return {};
}

// 물품 소분류 판정 (DB private.goods_sub와 같은 규칙 — 내 주변 찾기처럼 DB가 소분류를 주지 않을 때만 쓴다)
const SUB_RULES: [string, RegExp][] = [
  ["baby", /(육아|유아|아기|영아|신생아|유모차|보행기|카시트|바운서|장난감|젖병|기저귀)/],
  ["clothes", /(의류|교복|(^|[^측])정장|한복|아동복|패딩|외투|코트|원피스|넥타이|운동복)/],
  ["books", /(도서(?!관)|그림책|만화|문제집|학습서|전집|교재|동화)/],
  ["camping", /(캠핑|텐트|타프|아이스박스|침낭|코펠|버너|랜턴|그늘막|낚시|자전거|등산|레저|킥보드|구명조끼)/],
  ["tools", /(공구|드릴|드라이버|렌치|스패너|몽키|망치|해머|톱|펜치|니퍼|플라이어|바이스|사다리|줄자|글루건|실리콘건|타카|그라인더|절단기|커터|가위|삽|펌프|양수기|분무기|소독기|전선릴|용접|압축기|청소기|이사|파티|테이블|의자|생활용품)/],
];
const CLASS_LABEL: [string, RegExp][] = [
  ["baby", /^(물품 > )?육아용품/],
  ["clothes", /^물품 > 의류/],
  ["books", /^물품 > 도서/],
  ["tools", /^물품 > 공구·생활용품/],
  ["camping", /^물품 > 캠핑·레저/],
  ["other", /^물품 > 기타/],
];
export function goodsSub(r: { category: string; name: string; class_name?: string | null }) {
  if (r.category !== "goods") return null;
  const cls = r.class_name ?? "";
  const t = `${r.name} ${cls}`;
  return CLASS_LABEL.find(([, re]) => re.test(cls))?.[0] ?? SUB_RULES.find(([, re]) => re.test(t))?.[0] ?? "other";
}

// 나눔터 주소: /share?group=goods&sub=camping, /share?category=parking
export const shareHref = (g: Group, i?: SubItem) =>
  !i ? `/share?group=${g.key}` : i.sub ? `/share?category=goods&sub=${i.sub}` : `/share?category=${i.category}`;

// 모음터 주소: 물품은 개인 신청서(분류 선택된 채), 공간·교육은 기관 신청서
export const gatherHref = (g: Group, i?: SubItem) =>
  g.key === "goods" ? `/gather/new/personal${i?.sub ? `?category=${i.sub}` : ""}` : `/gather/new/org${i ? `?category=${i.category}` : ""}`;
