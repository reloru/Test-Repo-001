/// <reference types="@cloudflare/workers-types" />
import type { Env, ChatRequest } from "./types";
import { checkRateLimit } from "./rateLimit";

export { ConversationSession } from "./session";

const SESSION_ID_PATTERN = /^[a-zA-Z0-9-]{8,64}$/;
const MAX_MESSAGE_LENGTH = 2000;

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const cors = corsHeaders(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    try {
      if (url.pathname === "/api/health") {
        return json({ ok: true, model: env.CLAUDE_MODEL }, 200, cors);
      }

      if (url.pathname === "/api/chat" && request.method === "POST") {
        return await handleChat(request, env, cors);
      }

      if (url.pathname === "/api/history" && request.method === "GET") {
        const sessionId = url.searchParams.get("sessionId") ?? "";
        if (!SESSION_ID_PATTERN.test(sessionId)) {
          return json({ error: "Invalid sessionId" }, 400, cors);
        }
        const stub = sessionStub(env, sessionId);
        const res = await stub.fetch("https://session/history");
        return withCors(res, cors);
      }

      if (url.pathname === "/api/session" && request.method === "DELETE") {
        const sessionId = url.searchParams.get("sessionId") ?? "";
        if (!SESSION_ID_PATTERN.test(sessionId)) {
          return json({ error: "Invalid sessionId" }, 400, cors);
        }
        const stub = sessionStub(env, sessionId);
        const res = await stub.fetch("https://session/reset", { method: "DELETE" });
        return withCors(res, cors);
      }

      return json({ error: "Not found" }, 404, cors);
    } catch (err) {
      console.error("Unhandled error:", err);
      return json({ error: "Internal server error" }, 500, cors);
    }
  },
} satisfies ExportedHandler<Env>;

async function handleChat(
  request: Request,
  env: Env,
  cors: Record<string, string>,
): Promise<Response> {
  const rate = await checkRateLimit(env, request);
  if (!rate.allowed) {
    return json({ error: "Rate limit exceeded. Try again in a minute." }, 429, {
      ...cors,
      "Retry-After": "60",
    });
  }

  let body: ChatRequest;
  try {
    body = (await request.json()) as ChatRequest;
  } catch {
    return json({ error: "Invalid JSON body" }, 400, cors);
  }

  if (typeof body.sessionId !== "string" || !SESSION_ID_PATTERN.test(body.sessionId)) {
    return json({ error: "Invalid sessionId" }, 400, cors);
  }
  if (typeof body.message !== "string" || body.message.trim().length === 0) {
    return json({ error: "Message is required" }, 400, cors);
  }
  if (body.message.length > MAX_MESSAGE_LENGTH) {
    return json({ error: `Message too long (max ${MAX_MESSAGE_LENGTH} chars)` }, 400, cors);
  }

  const stub = sessionStub(env, body.sessionId);
  const res = await stub.fetch("https://session/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId: body.sessionId, message: body.message.trim() }),
  });
  return withCors(res, cors);
}

function sessionStub(env: Env, sessionId: string): DurableObjectStub {
  const id = env.CONVERSATION_SESSIONS.idFromName(sessionId);
  return env.CONVERSATION_SESSIONS.get(id);
}

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get("Origin") ?? "";
  const allowed = env.ALLOWED_ORIGINS.split(",").map((o) => o.trim());
  const headers: Record<string, string> = {
    "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Access-Control-Max-Age": "86400",
    Vary: "Origin",
  };
  if (allowed.includes(origin)) {
    headers["Access-Control-Allow-Origin"] = origin;
  }
  return headers;
}

function withCors(res: Response, cors: Record<string, string>): Response {
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(cors)) out.headers.set(k, v);
  return out;
}

function json(
  data: unknown,
  status: number,
  headers: Record<string, string>,
): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}
