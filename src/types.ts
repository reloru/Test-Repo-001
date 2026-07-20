import type { SessionAgent } from "./agent/session-agent";
import type { JarvisMCP } from "./mcp/server";

export interface Env {
  // Bindings
  AI: Ai;
  DB: D1Database;
  JARVIS_KV: KVNamespace;
  ASSETS: Fetcher;
  SESSION_AGENT: DurableObjectNamespace<SessionAgent>;
  JARVIS_MCP: DurableObjectNamespace<JarvisMCP>;

  // Vars (wrangler.jsonc "vars")
  AI_MODEL: string;
  APP_NAME: string;

  // Secrets (set via `wrangler secret put`)
  ASSISTANT_TOKEN?: string;
}

/** Result of executing a tool. `deviceAction`, if present, is surfaced to the client verbatim. */
export interface ToolResult {
  content: unknown;
  deviceAction?: DeviceAction;
}

/** A structured instruction for the client (PWA / Android app / iOS Shortcut) to perform a
 * native, on-device action the Worker itself cannot perform. See CLAUDE.md "Device actions". */
export interface DeviceAction {
  type:
    | "open_app"
    | "open_settings"
    | "set_alarm"
    | "set_timer"
    | "create_note"
    | "open_url"
    | "speak";
  /** Freeform target understood by the per-platform executor, e.g. "wifi", "safari", "camera". */
  target?: string;
  params?: Record<string, unknown>;
}

/** A single turn persisted as conversation history. Tool-call steps within a turn are not
 * persisted - only the final user/assistant text - keeping history compact and model-agnostic. */
export interface ChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatResponse {
  reply: string;
  deviceActions: DeviceAction[];
  sessionId: string;
}
