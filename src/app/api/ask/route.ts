// AI 검색: 질문 → 모델(LLM 어댑터)이 도구로 내부 DB·공유누리 상세를 찾아봄 → 자연어 답변 + 추천 카드
// 응답은 한 줄에 JSON 하나(AskEvent)씩 흘려보낸다. 모델은 환경변수로 바꾼다(src/lib/ai-search/llm.ts).
import { getProvider, LlmError, type LlmMessage, type ToolResult } from "@/lib/ai-search/llm";
import { contextNote, SYSTEM_PROMPT } from "@/lib/ai-search/prompt";
import { runTool, TOOLS, type ToolContext } from "@/lib/ai-search/tools";
import type { AskEvent, AskRequest } from "@/lib/ai-search/types";
import { clientIpHash, readJson, serverSupabase } from "@/lib/server-guard";

export const maxDuration = 60;

const MAX_ROUNDS = 8; // 도구 호출 왕복 상한
// 화면에 결과를 내보내기만 하는 도구. 답변 글과 함께 이것만 불렀으면 모델을 한 번 더 부르지 않고 끝낸다
const FINAL_TOOLS = new Set(["show_recommendations", "suggest_followups"]);

// 같은 접속자 10분에 20번까지 (서버 인스턴스별 대략적 제한)
const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT = 20;
const hits = new Map<string, number[]>();
function rateLimited(key: string) {
  const now = Date.now();
  const recent = (hits.get(key) ?? []).filter((t) => now - t < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(key, recent);
  return recent.length > RATE_LIMIT;
}

function buildMessages(body: AskRequest): LlmMessage[] {
  // 앞선 대화는 글만 이어 붙인다 (user로 시작해 번갈아 나오도록 정리)
  const history = (body.history ?? [])
    .filter((t) => (t.role === "user" || t.role === "assistant") && typeof t.content === "string" && t.content.trim())
    .slice(-6)
    .map((t) => ({ role: t.role, content: t.content.slice(0, 2000) }));
  while (history.length && history[0].role !== "user") history.shift();
  const alternating = history.filter((t, i) => i === 0 || t.role !== history[i - 1].role);
  if (alternating.at(-1)?.role === "user") alternating.pop();

  return [
    ...alternating.map((t): LlmMessage => (t.role === "user" ? { role: "user", text: t.content } : { role: "assistant", text: t.content, toolCalls: [] })),
    { role: "user", text: `${contextNote(body.location)}\n\n${body.question.trim()}` },
  ];
}

export async function POST(request: Request) {
  const body = await readJson<AskRequest>(request);
  const question = body?.question?.trim();
  if (!body || !question) return Response.json({ error: "질문을 입력해 주세요." }, { status: 400 });
  if (question.length > 300) return Response.json({ error: "질문은 300자 이내로 입력해 주세요." }, { status: 400 });
  const llm = getProvider(body.engine === "alt" ? "alt" : "main");
  if (!llm) {
    return Response.json({ error: "AI 검색이 아직 설정되지 않았어요 (모델 API 키 없음)." }, { status: 503 });
  }
  if (rateLimited(clientIpHash(request.headers))) {
    return Response.json({ error: "질문이 너무 많아요. 잠시 후 다시 시도해 주세요." }, { status: 429 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (event: AskEvent) => controller.enqueue(encoder.encode(JSON.stringify(event) + "\n"));
      const ctx: ToolContext = { location: body.location ?? null, resources: new Map(), details: new Map(), emit };
      const messages = buildMessages(body);
      let shownCount = 0;
      const usage = { rounds: 0, input_tokens: 0, output_tokens: 0 };

      try {
        for (let round = 0; round < MAX_ROUNDS; round++) {
          let wroteText = false;
          const turn = await llm.runTurn({
            system: SYSTEM_PROMPT,
            tools: TOOLS,
            messages,
            onText: (delta) => {
              wroteText ||= delta.trim() !== "";
              emit({ type: "text", delta });
            },
          });
          usage.rounds++;
          usage.input_tokens += turn.usage.input;
          usage.output_tokens += turn.usage.output;

          if (turn.stop === "refusal") {
            emit({ type: "error", message: "이 질문에는 답변할 수 없어요. 공유자원을 찾는 질문으로 다시 물어봐 주세요." });
            break;
          }
          if (turn.toolCalls.length === 0 || turn.stop === "max_tokens") break;

          messages.push({ role: "assistant", text: turn.text, toolCalls: turn.toolCalls, raw: turn.raw });
          const results = await Promise.all(
            turn.toolCalls.map(async (tool): Promise<ToolResult> => {
              try {
                const result = await runTool(tool.name, tool.input, ctx);
                if (tool.name === "show_recommendations") shownCount = (result as { shown: number }).shown;
                return { id: tool.id, content: JSON.stringify(result) };
              } catch (e) {
                const msg = e instanceof Error ? e.message : "도구 실행 오류";
                return { id: tool.id, content: msg, isError: true };
              }
            }),
          );
          messages.push({ role: "tool", results });
          if (wroteText && turn.toolCalls.every((t) => FINAL_TOOLS.has(t.name)) && !results.some((r) => r.isError)) break;
        }

        // 수요 분석용 기록 (실패해도 무시)
        serverSupabase
          .from("search_logs")
          .insert({ query: `[AI] ${question}`.slice(0, 200), result_count: shownCount })
          .then(() => {});
      } catch (e) {
        const message =
          e instanceof LlmError && e.kind === "rate_limit"
            ? "지금 이용자가 많아요. 잠시 후 다시 시도해 주세요."
            : e instanceof LlmError && e.kind === "auth"
              ? "AI 검색 설정(모델 API 키)이 올바르지 않아요."
              : "AI 검색 중 문제가 생겼어요. 잠시 후 다시 시도해 주세요.";
        console.error("[ask]", llm.id, e);
        emit({ type: "error", message });
      }
      // 개발 환경에서만 토큰 사용량과 모델 이름을 함께 보낸다 (Haiku 5.5 기준 단가: 입력 $0.10, 출력 $0.50 / 100만 토큰, 캐시 할인 미반영)
      const usd = (usage.input_tokens * 0.1 + usage.output_tokens * 0.5) / 1e6;
      emit(
        process.env.NODE_ENV === "production"
          ? { type: "done", model: llm.id }
          : { type: "done", model: llm.id, usage: { ...usage, usd: Math.round(usd * 1e5) / 1e5 } },
      );
      controller.close();
    },
  });

  return new Response(stream, {
    headers: { "Content-Type": "application/x-ndjson; charset=utf-8", "Cache-Control": "no-store" },
  });
}
