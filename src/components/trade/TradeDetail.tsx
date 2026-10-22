"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { formatDate, timeAgo } from "@/lib/format";
import {
  addComment,
  deleteComment,
  deleteTradePost,
  getTradePost,
  kindOf,
  listComments,
  setTradeStatus,
  TRADE_STATUS,
  tradeCategoryOf,
  type TradeComment,
  type TradePost,
  type TradeStatus,
} from "@/lib/trade";
import ComingSoon from "../ComingSoon";
import { PhotoGallery } from "../PhotoUploader";
import { Breadcrumb, inputCls, primaryBtn, secondaryBtn } from "../ui";

export default function TradeDetail({ id }: { id: string }) {
  const router = useRouter();
  const [post, setPost] = useState<TradePost | null | undefined>();
  const [comments, setComments] = useState<TradeComment[]>([]);
  const loadedRef = useRef<string | null>(null); // 화면 재표시 때 조회수가 또 오르지 않게

  const reloadComments = useCallback(() => listComments(id).then(setComments), [id]);

  useEffect(() => {
    if (loadedRef.current === id) return;
    loadedRef.current = id;
    getTradePost(id).then(setPost).catch(() => setPost(null));
    listComments(id).then(setComments);
  }, [id]);

  if (post === null) return <ComingSoon title="글을 찾을 수 없어요" description="삭제되었거나 주소가 잘못되었어요." />;
  if (!post) return <main className="flex-1 p-10 text-center text-gray-400">불러오는 중…</main>;

  const kind = kindOf(post.kind);
  const cat = tradeCategoryOf(post.category);
  const region = [post.sido, post.sigungu, post.dong].filter(Boolean).join(" ");

  return (
    <main className="flex-1 bg-gray-50 px-4 py-6 md:px-6">
      <article className="mx-auto max-w-3xl">
        <Breadcrumb items={[{ href: "/", label: "홈" }, { href: "/trade", label: "바꿈터" }, { label: `${post.seq}번 글` }]} />

        <div className="mt-4 rounded-2xl border border-gray-200 bg-white p-6">
          {post.photos.length > 0 ? (
            <PhotoGallery paths={post.photos} alt={post.title} />
          ) : (
            <div aria-hidden className="grid h-40 place-items-center rounded-xl bg-gray-100 text-6xl">
              {cat.icon}
            </div>
          )}

          <div className="mt-5 flex items-center gap-3 border-b border-gray-200 pb-4">
            <span aria-hidden className="grid h-10 w-10 place-items-center rounded-full bg-primary-100 font-bold text-primary-700">
              {post.nickname.slice(0, 1)}
            </span>
            <div>
              <p className="font-semibold text-gray-900">{post.nickname}</p>
              <p className="text-xs text-gray-500">{region}</p>
            </div>
            <span className={`ml-auto rounded-md border px-2.5 py-1 text-sm font-semibold ${TRADE_STATUS[post.status].cls}`}>
              {TRADE_STATUS[post.status].label}
            </span>
          </div>

          <div className="mt-4">
            <div className="flex flex-wrap items-center gap-2 text-sm text-gray-500">
              <span className={`rounded-md border px-2 py-0.5 text-xs font-bold ${kind.cls}`}>{kind.label}</span>
              {cat.icon} {cat.label} · {timeAgo(post.created_at)}
            </div>
            <h1 className="mt-2 text-2xl font-bold text-gray-900">{post.title}</h1>
            {post.kind === "exchange" && post.want_item && (
              <p className="mt-2 rounded-lg bg-primary-50 px-3 py-2 text-sm text-primary-800">⇄ 바꾸고 싶은 물건: {post.want_item}</p>
            )}
            <p className="mt-4 whitespace-pre-line leading-7 text-gray-800">{post.body}</p>
            <p className="mt-4 text-xs text-gray-400">
              조회 {post.view_count} · 작성 {formatDate(post.created_at)}
            </p>
          </div>

          <OwnerActions
            post={post}
            onStatus={(s) => setPost({ ...post, status: s })}
            onDeleted={() => router.push("/trade")}
          />
        </div>

        <Comments postId={post.id} comments={comments} reload={reloadComments} />

        <div className="mt-4">
          <Link href="/trade" className={secondaryBtn}>
            ← 목록
          </Link>
        </div>
      </article>
    </main>
  );
}

// 글쓴이만: 비밀번호로 거래 상태 변경·삭제
function OwnerActions({ post, onStatus, onDeleted }: { post: TradePost; onStatus: (s: TradeStatus) => void; onDeleted: () => void }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const run = async (action: () => Promise<boolean>, ok: () => void) => {
    setMsg(null);
    try {
      if (await action()) ok();
      else setMsg("비밀번호가 맞지 않아요.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "처리하지 못했어요.");
    }
  };

  return (
    <div className="mt-6 border-t border-gray-200 pt-4">
      {!open ? (
        <button onClick={() => setOpen(true)} className="text-sm text-gray-500 hover:text-gray-800 hover:underline">
          글쓴이 메뉴 (거래 상태 변경·삭제)
        </button>
      ) : (
        <div className="space-y-3 rounded-xl bg-gray-50 p-4">
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="글 비밀번호"
            aria-label="글 비밀번호"
            autoComplete="current-password"
            className={`${inputCls} max-w-xs`}
          />
          <div className="flex flex-wrap gap-2">
            {(Object.keys(TRADE_STATUS) as TradeStatus[]).map((s) => (
              <button
                key={s}
                disabled={post.status === s || !password}
                onClick={() => run(() => setTradeStatus(post.id, password, s), () => (onStatus(s), setMsg("거래 상태를 바꿨어요.")))}
                className={`${secondaryBtn} disabled:opacity-40`}
              >
                {TRADE_STATUS[s].label}로 변경
              </button>
            ))}
            <button
              disabled={!password}
              onClick={() => confirm("글을 삭제할까요?") && run(() => deleteTradePost(post.id, password), onDeleted)}
              className="rounded-lg border border-danger-500 px-4 py-2 text-sm text-danger-600 hover:bg-danger-50 disabled:opacity-40"
            >
              삭제
            </button>
          </div>
          {msg && <p className="text-sm text-gray-700">{msg}</p>}
        </div>
      )}
    </div>
  );
}

function Comments({ postId, comments, reload }: { postId: string; comments: TradeComment[]; reload: () => Promise<void> }) {
  const [form, setForm] = useState({ nickname: "", password: "", body: "" });
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  return (
    <section className="mt-4 rounded-2xl border border-gray-200 bg-white p-6">
      <h2 className="font-bold text-gray-900">
        댓글 <span className="text-primary-600">{comments.length}</span>
      </h2>
      <p className="mt-1 text-xs text-gray-500">거래 약속은 댓글로 정해요. 전화번호 등 개인정보는 남기지 마세요.</p>

      <ul className="mt-4 divide-y divide-gray-100">
        {comments.map((c) => (
          <li key={c.id} className="py-3">
            <div className="flex items-center gap-2 text-sm">
              <b className="text-gray-900">{c.nickname}</b>
              <span className="text-xs text-gray-400">{timeAgo(c.created_at)}</span>
              <button
                onClick={async () => {
                  const pw = prompt("댓글 비밀번호를 입력하세요");
                  if (!pw) return;
                  if (await deleteComment(c.id, pw).catch(() => false)) reload();
                  else alert("비밀번호가 맞지 않아요.");
                }}
                className="ml-auto text-xs text-gray-400 hover:text-danger-600"
              >
                삭제
              </button>
            </div>
            <p className="mt-1 whitespace-pre-line text-sm text-gray-800">{c.body}</p>
          </li>
        ))}
        {comments.length === 0 && <li className="py-4 text-sm text-gray-400">첫 댓글을 남겨 보세요.</li>}
      </ul>

      <form
        onSubmit={async (e) => {
          e.preventDefault();
          setSending(true);
          setError(null);
          try {
            await addComment(postId, form);
            setForm((f) => ({ ...f, body: "" }));
            await reload();
          } catch (err) {
            setError(err instanceof Error ? err.message : "댓글을 남기지 못했어요.");
          } finally {
            setSending(false);
          }
        }}
        className="mt-4 space-y-2 border-t border-gray-200 pt-4"
      >
        <div className="grid grid-cols-2 gap-2">
          <input
            required
            minLength={2}
            maxLength={20}
            value={form.nickname}
            onChange={(e) => setForm({ ...form, nickname: e.target.value })}
            placeholder="닉네임"
            aria-label="댓글 닉네임"
            className={inputCls}
          />
          <input
            required
            type="password"
            minLength={4}
            maxLength={30}
            value={form.password}
            onChange={(e) => setForm({ ...form, password: e.target.value })}
            placeholder="비밀번호 (삭제용)"
            aria-label="댓글 비밀번호"
            autoComplete="new-password"
            className={inputCls}
          />
        </div>
        <textarea
          required
          maxLength={500}
          rows={3}
          value={form.body}
          onChange={(e) => setForm({ ...form, body: e.target.value })}
          placeholder="예) 혹시 토요일 오후에 자양동 주민센터 앞에서 받을 수 있을까요?"
          aria-label="댓글 내용"
          className={inputCls}
        />
        {error && <p className="text-sm text-danger-600">{error}</p>}
        <div className="flex justify-end">
          <button disabled={sending} className={primaryBtn}>
            {sending ? "등록 중…" : "댓글 등록"}
          </button>
        </div>
      </form>
    </section>
  );
}
