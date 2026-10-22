// 바꿈터(물물교환 게시판)
import { supabase } from "./supabase";

export type TradeKind = "share" | "exchange" | "wanted";
export type TradeCategory = "baby" | "clothes" | "books" | "living" | "tools" | "sports" | "digital" | "etc";
export type TradeStatus = "open" | "reserved" | "done";

export const TRADE_KINDS: { value: TradeKind; label: string; desc: string; cls: string }[] = [
  { value: "share", label: "나눔", desc: "필요한 분께 무료로 드려요", cls: "bg-success-50 text-success-700 border-success-100" },
  { value: "exchange", label: "교환", desc: "내 물건과 바꿔요", cls: "bg-primary-50 text-primary-700 border-primary-100" },
  { value: "wanted", label: "구해요", desc: "이런 물건을 찾아요", cls: "bg-secondary-50 text-secondary-700 border-secondary-100" },
];

export const TRADE_CATEGORIES: { value: TradeCategory; label: string; icon: string }[] = [
  { value: "baby", label: "유아·아동", icon: "🧸" },
  { value: "clothes", label: "의류·교복", icon: "👕" },
  { value: "books", label: "도서", icon: "📚" },
  { value: "living", label: "생활·주방", icon: "🍳" },
  { value: "tools", label: "공구·캠핑", icon: "🧰" },
  { value: "sports", label: "운동·취미", icon: "⚽" },
  { value: "digital", label: "디지털·가전", icon: "💻" },
  { value: "etc", label: "기타", icon: "📦" },
];

export const TRADE_STATUS: Record<TradeStatus, { label: string; cls: string }> = {
  open: { label: "거래가능", cls: "bg-white text-gray-700 border-gray-300" },
  reserved: { label: "예약중", cls: "bg-success-600 text-white border-success-600" },
  done: { label: "거래완료", cls: "bg-gray-700 text-white border-gray-700" },
};

export const kindOf = (v: string) => TRADE_KINDS.find((k) => k.value === v) ?? TRADE_KINDS[0];
export const tradeCategoryOf = (v: string) => TRADE_CATEGORIES.find((c) => c.value === v) ?? TRADE_CATEGORIES[7];

export type TradeListItem = {
  id: string;
  seq: number;
  kind: TradeKind;
  category: TradeCategory;
  title: string;
  want_item: string | null;
  sido: string;
  sigungu: string | null;
  dong: string | null;
  nickname: string;
  photo: string | null;
  status: TradeStatus;
  view_count: number;
  comment_count: number;
  created_at: string;
  total: number;
};

export type TradePost = Omit<TradeListItem, "photo" | "comment_count" | "total"> & {
  body: string;
  photos: string[];
  updated_at: string;
};

export type TradeComment = { id: string; nickname: string; body: string; created_at: string };

export const TRADE_PAGE_SIZE = 20;

export async function listTradePosts(f: {
  kind?: TradeKind;
  category?: TradeCategory;
  sido?: string;
  q?: string;
  openOnly?: boolean;
  page?: number;
}) {
  const { data, error } = await supabase.rpc("list_trade_posts", {
    p_kind: f.kind ?? null,
    p_category: f.category ?? null,
    p_sido: f.sido ?? null,
    p_q: f.q?.trim() || null,
    p_open_only: f.openOnly ?? false,
    p_page: f.page ?? 1,
    p_size: TRADE_PAGE_SIZE,
  });
  if (error) throw new Error(error.message);
  const items = (data ?? []) as TradeListItem[];
  return { items, total: items[0]?.total ?? 0 };
}

export async function getTradePost(id: string) {
  const { data, error } = await supabase.rpc("get_trade_post", { p_id: id });
  if (error) throw new Error(error.message);
  return ((data ?? [])[0] ?? null) as TradePost | null;
}

export async function listComments(postId: string) {
  const { data } = await supabase.rpc("list_trade_comments", { p_post_id: postId });
  return (data ?? []) as TradeComment[];
}

export class TradeError extends Error {
  constructor(message: string, public captcha = false) {
    super(message);
  }
}

async function post<T>(url: string, body: unknown): Promise<T> {
  const res = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new TradeError(data.error ?? "처리 중 오류가 발생했어요.", Boolean(data.captcha));
  return data as T;
}

export const createTradePost = (p: Record<string, unknown>, captchaToken: string, captchaAnswer: string) =>
  post<{ id: string }>("/api/trade", { post: p, captchaToken, captchaAnswer });

export const addComment = (postId: string, comment: { nickname: string; password: string; body: string }) =>
  post<{ id: string }>("/api/trade/comment", { postId, comment });

// 비밀번호로 확인하는 작업은 DB 함수가 직접 검증한다
export async function setTradeStatus(id: string, password: string, status: TradeStatus) {
  const { data, error } = await supabase.rpc("set_trade_status", { p_id: id, p_password: password, p_status: status });
  if (error) throw new Error(error.message);
  return data as boolean;
}

export async function deleteTradePost(id: string, password: string) {
  const { data, error } = await supabase.rpc("delete_trade_post", { p_id: id, p_password: password });
  if (error) throw new Error(error.message);
  return data as boolean;
}

export async function deleteComment(id: string, password: string) {
  const { data, error } = await supabase.rpc("delete_trade_comment", { p_id: id, p_password: password });
  if (error) throw new Error(error.message);
  return data as boolean;
}
