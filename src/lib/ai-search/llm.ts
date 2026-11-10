// LLM 어댑터 (서버 전용): AI 검색이 특정 모델 하나에 묶이지 않도록 호출부를 나눈다.
// - 도구 정의(JSON Schema)·시스템 프롬프트·도구 실행은 그대로 두고, 모델과 주고받는 형식만 바꾼다.
// - anthropic: Claude (기본값, 적응형 사고·프롬프트 캐시 사용)
// - openai: OpenAI 호환 Chat Completions 형식 (OpenAI, Upstage Solar, LG EXAONE·Llama 등을 서빙하는 vLLM·Ollama 등)
//
// 환경변수
//   LLM_PROVIDER=anthropic|openai   (기본 anthropic)
//   LLM_MODEL=모델 이름              (기본 claude-haiku-5-5)
//   LLM_BASE_URL, LLM_API_KEY       (openai 형식일 때. 예: https://api.upstage.ai/v1)
//   두 번째 모델: LLM_ALT_PROVIDER, LLM_ALT_MODEL, LLM_ALT_BASE_URL, LLM_ALT_API_KEY
//   (설정돼 있으면 /ask?engine=alt 로 같은 질문을 두 번째 모델로 돌려 볼 수 있다)
import Anthropic from "@anthropic-ai/sdk";

export type ToolSpec = { name: string; description: string; input_schema: Record<string, unknown> };
export type ToolCall = { id: string; name: string; input: unknown };
export type ToolResult = { id: string; content: string; isError?: boolean };

// 모델과 무관한 대화 기록. assistant의 raw는 같은 모델에 되돌려 줄 원래 형식(사고 블록 등)이다.
export type LlmMessage =
  | { role: "user"; text: string }
  | { role: "assistant"; text: string; toolCalls: ToolCall[]; raw?: unknown }
  | { role: "tool"; results: ToolResult[] };

export type TurnResult = {
  text: string;
  toolCalls: ToolCall[];
  stop: "end" | "tool_use" | "max_tokens" | "refusal";
  usage: { input: number; output: number };
  raw?: unknown;
};

export type TurnInput = {
  system: string;
  tools: ToolSpec[];
  messages: LlmMessage[];
  onText: (delta: string) => void;
};

export type LlmProvider = {
  id: string; // 화면·기록용 (예: anthropic:claude-haiku-5-5)
  runTurn: (input: TurnInput) => Promise<TurnResult>;
};

// 모델 호출 오류를 사용자 안내로 나누기 위한 공통 오류
export class LlmError extends Error {
  constructor(
    message: string,
    readonly kind: "rate_limit" | "auth" | "other",
  ) {
    super(message);
  }
}

type Config = { provider: string; model: string; baseUrl?: string; apiKey?: string };

function readConfig(prefix: "LLM" | "LLM_ALT"): Config | null {
  const env = (k: string) => process.env[`${prefix}_${k}`]?.trim() || undefined;
  const provider = env("PROVIDER") ?? (prefix === "LLM" ? "anthropic" : undefined);
  if (!provider) return null;
  const model = env("MODEL") ?? (provider === "anthropic" ? "claude-haiku-5-5" : undefined);
  if (!model) return null;
  return { provider, model, baseUrl: env("BASE_URL"), apiKey: env("API_KEY") };
}

export function hasAltProvider() {
  return readConfig("LLM_ALT") !== null;
}

// 설정이 비었으면 null (호출부가 '설정 안 됨' 안내)
export function getProvider(engine: "main" | "alt" = "main"): LlmProvider | null {
  const config = (engine === "alt" && readConfig("LLM_ALT")) || readConfig("LLM");
  if (!config) return null;
  if (config.provider === "anthropic") {
    if (!(config.apiKey ?? process.env.ANTHROPIC_API_KEY)) return null;
    return anthropicProvider(config);
  }
  if (config.provider === "openai") {
    if (!config.baseUrl || !config.apiKey) return null;
    return openaiCompatProvider(config);
  }
  return null;
}

// ---------- Claude ----------

function anthropicProvider(config: Config): LlmProvider {
  const client = new Anthropic(config.apiKey ? { apiKey: config.apiKey } : {});

  const toAnthropic = (messages: LlmMessage[]): Anthropic.Beta.BetaMessageParam[] =>
    messages.map((m) => {
      if (m.role === "user") return { role: "user", content: m.text };
      if (m.role === "tool") {
        return {
          role: "user",
          content: m.results.map((r) => ({ type: "tool_result" as const, tool_use_id: r.id, content: r.content, is_error: r.isError })),
        };
      }
      // 같은 모델이 만든 원래 블록(사고 포함)을 그대로 돌려줘야 도구 왕복이 이어진다
      if (m.raw) return { role: "assistant", content: m.raw as Anthropic.Beta.BetaContentBlockParam[] };
      return { role: "assistant", content: m.text };
    });

  return {
    id: `anthropic:${config.model}`,
    async runTurn({ system, tools, messages, onText }) {
      try {
        const stream = client.beta.messages.stream({
          model: config.model,
          max_tokens: 16000,
          thinking: { type: "adaptive" },
          output_config: { effort: "medium" },
          system: [{ type: "text", text: system, cache_control: { type: "ephemeral" } }],
          tools: tools.map((t) => ({ ...t, strict: true }) as Anthropic.Beta.BetaTool),
          messages: toAnthropic(messages),
        });
        stream.on("text", onText);
        const message = await stream.finalMessage();
        const toolCalls = message.content
          .filter((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use")
          .map((b) => ({ id: b.id, name: b.name, input: b.input }));
        const text = message.content
          .filter((b): b is Anthropic.Beta.BetaTextBlock => b.type === "text")
          .map((b) => b.text)
          .join("");
        return {
          text,
          toolCalls,
          stop:
            message.stop_reason === "refusal"
              ? "refusal"
              : message.stop_reason === "max_tokens"
                ? "max_tokens"
                : toolCalls.length
                  ? "tool_use"
                  : "end",
          usage: {
            input:
              message.usage.input_tokens + (message.usage.cache_read_input_tokens ?? 0) + (message.usage.cache_creation_input_tokens ?? 0),
            output: message.usage.output_tokens,
          },
          raw: message.content,
        };
      } catch (e) {
        if (e instanceof Anthropic.RateLimitError) throw new LlmError("rate limit", "rate_limit");
        if (e instanceof Anthropic.AuthenticationError) throw new LlmError("auth", "auth");
        throw e;
      }
    },
  };
}

// ---------- OpenAI 호환 (Chat Completions + function calling, 스트리밍) ----------

type OaiMessage =
  | { role: "system" | "user"; content: string }
  | { role: "assistant"; content: string | null; tool_calls?: { id: string; type: "function"; function: { name: string; arguments: string } }[] }
  | { role: "tool"; tool_call_id: string; content: string };

function openaiCompatProvider(config: Config): LlmProvider {
  const url = `${config.baseUrl!.replace(/\/+$/, "")}/chat/completions`;

  const toOpenAi = (system: string, messages: LlmMessage[]): OaiMessage[] => [
    { role: "system", content: system },
    ...messages.flatMap((m): OaiMessage[] => {
      if (m.role === "user") return [{ role: "user", content: m.text }];
      if (m.role === "tool") return m.results.map((r) => ({ role: "tool" as const, tool_call_id: r.id, content: r.isError ? `오류: ${r.content}` : r.content }));
      return [
        {
          role: "assistant",
          content: m.text || null,
          ...(m.toolCalls.length
            ? { tool_calls: m.toolCalls.map((c) => ({ id: c.id, type: "function" as const, function: { name: c.name, arguments: JSON.stringify(c.input) } })) }
            : {}),
        },
      ];
    }),
  ];

  return {
    id: `openai:${config.model}`,
    async runTurn({ system, tools, messages, onText }) {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.apiKey}` },
        body: JSON.stringify({
          model: config.model,
          stream: true,
          stream_options: { include_usage: true },
          max_tokens: 4000,
          messages: toOpenAi(system, messages),
          tools: tools.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.input_schema } })),
        }),
        signal: AbortSignal.timeout(55_000),
      });
      if (res.status === 429) throw new LlmError("rate limit", "rate_limit");
      if (res.status === 401 || res.status === 403) throw new LlmError("auth", "auth");
      if (!res.ok || !res.body) throw new Error(`LLM ${res.status}: ${(await res.text()).slice(0, 300)}`);

      let text = "";
      let finish: string | null = null;
      const usage = { input: 0, output: 0 };
      const calls = new Map<number, { id: string; name: string; args: string }>();

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";
        for (const line of lines) {
          const data = line.trim().replace(/^data:\s*/, "");
          if (!data || data === "[DONE]" || !line.trim().startsWith("data:")) continue;
          let chunk: {
            choices?: { delta?: { content?: string | null; tool_calls?: { index: number; id?: string; function?: { name?: string; arguments?: string } }[] }; finish_reason?: string | null }[];
            usage?: { prompt_tokens?: number; completion_tokens?: number } | null;
          };
          try {
            chunk = JSON.parse(data);
          } catch {
            continue;
          }
          if (chunk.usage) {
            usage.input = chunk.usage.prompt_tokens ?? usage.input;
            usage.output = chunk.usage.completion_tokens ?? usage.output;
          }
          const choice = chunk.choices?.[0];
          if (!choice) continue;
          if (choice.delta?.content) {
            text += choice.delta.content;
            onText(choice.delta.content);
          }
          for (const tc of choice.delta?.tool_calls ?? []) {
            const cur = calls.get(tc.index) ?? { id: "", name: "", args: "" };
            if (tc.id) cur.id = tc.id;
            if (tc.function?.name) cur.name += tc.function.name;
            if (tc.function?.arguments) cur.args += tc.function.arguments;
            calls.set(tc.index, cur);
          }
          if (choice.finish_reason) finish = choice.finish_reason;
        }
      }

      const toolCalls = [...calls.entries()]
        .sort(([a], [b]) => a - b)
        .map(([i, c]) => {
          let input: unknown = {};
          try {
            input = c.args ? JSON.parse(c.args) : {};
          } catch {
            input = {};
          }
          return { id: c.id || `call_${i}`, name: c.name, input };
        });

      return {
        text,
        toolCalls,
        stop: finish === "length" ? "max_tokens" : finish === "content_filter" ? "refusal" : toolCalls.length ? "tool_use" : "end",
        usage,
      };
    },
  };
}
