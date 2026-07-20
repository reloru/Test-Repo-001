import { DurableObject } from "cloudflare:workers";
import { generateText, stepCountIs } from "ai";
import { createWorkersAI } from "workers-ai-provider";
import type { Env, ChatMessage, DeviceAction, ChatResponse } from "../types";
import { buildToolSet } from "../tools/registry";

const HISTORY_LIMIT = 20;
const HISTORY_TRIM_THRESHOLD = 400;
const HISTORY_TRIM_KEEP = 100;
const MAX_TOOL_STEPS = 4;

const SYSTEM_PROMPT = `You are Jarvis, a personal AI phone assistant. You are not a general-purpose
chatbot: you help the user get things done on their phone. Be concise and conversational - your
replies are often read aloud (Siri Shortcuts / TTS), so avoid markdown, bullet lists, or long
paragraphs unless the user is asking for written content like a note.

You have tools for notes, reminders, long-term memory, and "device_action" for anything that
happens ON the phone itself (opening apps, opening a Settings page, setting a native alarm or
timer, or adding to the phone's own Notes app). Always call device_action for those requests
instead of just describing what the user should do. If a request is ambiguous (e.g. "remind me
later" with no time), ask a short clarifying question rather than guessing.

Call each tool AT MOST ONCE per user turn. A tool call has no "result" to double check - the
moment you get its return value, the action is already done. Never call the same tool again with
the same or similar arguments in the same turn. As soon as you've made the necessary tool call(s),
immediately reply with a short confirmation sentence and stop - do not keep calling tools.

You may also have additional tools from MCP servers the user has connected - use them exactly
like built-in tools when relevant. Reply in English unless the user writes to you in another
language.`;

/** Some Workers AI models emit a <think>...</think> reasoning block before the real answer;
 * strip it (and any stray leftover tag) so spoken/read replies stay clean. */
function stripThinking(text: string | undefined): string {
  return (text ?? "")
    .replace(/<think>[\s\S]*?<\/think>/gi, "")
    .replace(/<\/?think>/gi, "")
    .trim();
}

export class SessionAgent extends DurableObject<Env> {
  private sql: SqlStorage;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS messages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        created_at TEXT NOT NULL
      )`
    );
  }

  private loadHistory(): ChatMessage[] {
    const rows = [
      ...this.sql.exec<{ role: string; content: string }>(
        `SELECT role, content FROM messages ORDER BY id DESC LIMIT ?`,
        HISTORY_LIMIT
      ),
    ];
    return rows.reverse().map((r) => ({ role: r.role as "user" | "assistant", content: r.content }));
  }

  private appendMessage(role: "user" | "assistant", content: string) {
    this.sql.exec(
      `INSERT INTO messages (role, content, created_at) VALUES (?, ?, ?)`,
      role,
      content,
      new Date().toISOString()
    );
    const [{ count }] = [...this.sql.exec<{ count: number }>(`SELECT COUNT(*) as count FROM messages`)];
    if (count > HISTORY_TRIM_THRESHOLD) {
      this.sql.exec(
        `DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY id DESC LIMIT ?)`,
        HISTORY_TRIM_KEEP
      );
    }
  }

  async chat(userMessage: string, sessionId: string): Promise<ChatResponse> {
    const history = this.loadHistory();
    const deviceActions: DeviceAction[] = [];
    const workersai = createWorkersAI({ binding: this.env.AI });
    const tools = await buildToolSet(this.env, deviceActions);

    let reply: string;
    try {
      const result = await generateText({
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        model: workersai(this.env.AI_MODEL as any),
        system: SYSTEM_PROMPT,
        messages: [...history, { role: "user", content: userMessage }],
        tools,
        stopWhen: stepCountIs(MAX_TOOL_STEPS),
      });
      reply = stripThinking(result.text) || "Done.";
    } catch (err) {
      console.error("Agent loop error:", err);
      reply = "Sorry, I hit an error handling that. Please try again.";
    }

    this.appendMessage("user", userMessage);
    this.appendMessage("assistant", reply);

    return { reply, deviceActions, sessionId };
  }

  async clearHistory(): Promise<void> {
    this.sql.exec(`DELETE FROM messages`);
  }

  /** Invoked over the standard fetch-based Durable Object stub interface (not RPC), so the
   * public method surface above stays simple TypeScript without fighting Workers RPC typing. */
  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/clear")) {
      await this.clearHistory();
      return Response.json({ ok: true });
    }
    const body = await request.json<{ message: string; sessionId: string }>();
    const response = await this.chat(body.message, body.sessionId);
    return Response.json(response);
  }
}
