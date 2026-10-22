// "3분 전", "어제" 같은 상대 시간 (일주일이 넘으면 날짜)
export function timeAgo(iso: string) {
  const diff = (Date.now() - new Date(iso).getTime()) / 1000;
  if (diff < 60) return "방금 전";
  if (diff < 3600) return `${Math.floor(diff / 60)}분 전`;
  if (diff < 86400) return `${Math.floor(diff / 3600)}시간 전`;
  if (diff < 172800) return "어제";
  if (diff < 604800) return `${Math.floor(diff / 86400)}일 전`;
  return formatDate(iso);
}

export const formatDate = (iso: string | null | undefined) => (iso ? new Date(iso).toLocaleDateString("ko-KR") : "-");
