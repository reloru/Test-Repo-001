/// <reference types="@cloudflare/workers-types" />

export interface Env {
  // Secret — set with `wrangler secret put ANTHROPIC_API_KEY`
  ANTHROPIC_API_KEY: string;

  // Vars from wrangler.toml
  ALLOWED_ORIGINS: string;
  CLAUDE_MODEL: string;
  RATE_LIMIT_PER_MINUTE: string;

  // Bindings
  CONVERSATION_SESSIONS: DurableObjectNamespace;
  ASSISTANT_KV: KVNamespace;
}

/** Body of POST /api/chat */
export interface ChatRequest {
  sessionId: string;
  message: string;
}

/** Response of POST /api/chat */
export interface ChatResponse {
  reply: string;
  /** Names of tools the assistant invoked while answering, for UI display. */
  toolsUsed: string[];
}

/** One conversational turn as stored in the Durable Object. */
export interface StoredMessage {
  role: "user" | "assistant";
  content: string;
  timestamp: number;
}

export interface ApiError {
  error: string;
}
