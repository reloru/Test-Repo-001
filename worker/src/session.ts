/// <reference types="@cloudflare/workers-types" />
import type { Env, StoredMessage, ChatResponse } from "./types";
import { runAssistantTurn } from "./ai";

// Keep this many recent turns as conversation memory. Only the user text and
// the final assistant text are stored — intermediate tool_use/tool_result
// blocks live only inside a single turn, which keeps trimming safe (no risk of
// orphaning a tool_use without its paired tool_result).
const MAX_HISTORY_MESSAGES = 30;

/**
 * Durable Object: one instance per assistant session (addressed by
 * idFromName(sessionId)). Holds the conversation memory and serializes turns —
 * two rapid-fire requests to the same session cannot interleave, because a DO
 * processes requests one at a time.
 */
export class ConversationSession implements DurableObject {
  private state: DurableObjectState;
  private env: Env;

  constructor(state: DurableObjectState, env: Env) {
    this.state = state;
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);

    if (request.method === "POST" && url.pathname === "/chat") {
      return this.handleChat(request);
    }
    if (request.method === "GET" && url.pathname === "/history") {
      const history = await this.getHistory();
      return Response.json({ messages: history });
    }
    if (request.method === "DELETE" && url.pathname === "/reset") {
      await this.state.storage.deleteAll();
      return Response.json({ ok: true });
    }
    return Response.json({ error: "Not found" }, { status: 404 });
  }

  private async handleChat(request: Request): Promise<Response> {
    const { message, sessionId } = (await request.json()) as {
      message: string;
      sessionId: string;
    };

    const history = await this.getHistory();

    const result = await runAssistantTurn(this.env, history, message, {
      env: this.env,
      sessionId,
    });

    const now = Date.now();
    const updated: StoredMessage[] = [
      ...history,
      { role: "user" as const, content: message, timestamp: now },
      { role: "assistant" as const, content: result.reply, timestamp: now },
    ].slice(-MAX_HISTORY_MESSAGES);
    await this.state.storage.put("history", updated);

    const body: ChatResponse = { reply: result.reply, toolsUsed: result.toolsUsed };
    return Response.json(body);
  }

  private async getHistory(): Promise<StoredMessage[]> {
    return (await this.state.storage.get<StoredMessage[]>("history")) ?? [];
  }
}
