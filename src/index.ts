import type { Env, ChatResponse } from "./types";
import { isAuthorized, unauthorized } from "./auth";
import * as notes from "./data/notes";
import * as reminders from "./data/reminders";
import * as mcpServers from "./data/mcpServers";
import { JarvisMCP } from "./mcp/server";

export { SessionAgent } from "./agent/session-agent";
export { JarvisMCP } from "./mcp/server";

const mcpHandler = JarvisMCP.serve("/mcp", { binding: "JARVIS_MCP" });

function json(data: unknown, status = 200): Response {
  return Response.json(data, {
    status,
    headers: { "access-control-allow-origin": "*" },
  });
}

function getSessionStub(env: Env, sessionId: string) {
  const id = env.SESSION_AGENT.idFromName(sessionId);
  return env.SESSION_AGENT.get(id);
}

async function callSession(env: Env, message: string, sessionId: string): Promise<ChatResponse> {
  const stub = getSessionStub(env, sessionId);
  const res = await stub.fetch("https://session-agent.internal/chat", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ message, sessionId }),
  });
  return res.json<ChatResponse>();
}

async function handleChat(request: Request, env: Env): Promise<Response> {
  const body = await request.json<{ message?: string; sessionId?: string }>();
  if (!body.message || typeof body.message !== "string") {
    return json({ error: "message is required" }, 400);
  }
  const sessionId = body.sessionId ?? "default";
  const result = await callSession(env, body.message, sessionId);
  return json(result);
}

/** Shortcuts-friendly variant: flat shape, single primary device action, easy to branch on
 * in the iOS Shortcuts app. See CLAUDE.md "iOS Shortcuts bridge". */
async function handleShortcut(request: Request, env: Env): Promise<Response> {
  const body = await request.json<{ message?: string; sessionId?: string }>();
  if (!body.message || typeof body.message !== "string") {
    return json({ error: "message is required" }, 400);
  }
  const sessionId = body.sessionId ?? "default";
  const result = await callSession(env, body.message, sessionId);
  const primary = result.deviceActions[0];
  return json({
    reply: result.reply,
    action: primary?.type ?? "none",
    target: primary?.target ?? "",
    params: primary?.params ?? {},
  });
}

async function handleClearSession(request: Request, env: Env): Promise<Response> {
  const body = await request.json<{ sessionId?: string }>().catch(() => ({}) as { sessionId?: string });
  const sessionId = body.sessionId ?? "default";
  const stub = getSessionStub(env, sessionId);
  await stub.fetch("https://session-agent.internal/clear", { method: "POST" });
  return json({ ok: true });
}

async function handleNotes(request: Request, env: Env, id?: string): Promise<Response> {
  if (request.method === "GET") {
    const query = new URL(request.url).searchParams.get("q") ?? undefined;
    return json(await notes.listNotes(env, query));
  }
  if (request.method === "POST") {
    const body = await request.json<{ title: string; body?: string }>();
    return json(await notes.createNote(env, body.title, body.body ?? ""), 201);
  }
  if (id && request.method === "PATCH") {
    const body = await request.json<{ title?: string; body?: string }>();
    const updated = await notes.updateNote(env, id, body);
    return updated ? json(updated) : json({ error: "not found" }, 404);
  }
  if (id && request.method === "DELETE") {
    const ok = await notes.deleteNote(env, id);
    return ok ? json({ ok: true }) : json({ error: "not found" }, 404);
  }
  return json({ error: "method not allowed" }, 405);
}

async function handleReminders(request: Request, env: Env, id?: string): Promise<Response> {
  if (request.method === "GET") {
    return json(await reminders.listReminders(env));
  }
  if (request.method === "POST") {
    const body = await request.json<{ text: string; due_at?: string }>();
    return json(await reminders.createReminder(env, body.text, body.due_at ?? null), 201);
  }
  if (id && request.method === "DELETE") {
    const ok = await reminders.deleteReminder(env, id);
    return ok ? json({ ok: true }) : json({ error: "not found" }, 404);
  }
  return json({ error: "method not allowed" }, 405);
}

async function handleMcpServers(request: Request, env: Env, id?: string): Promise<Response> {
  if (request.method === "GET") {
    const servers = await mcpServers.listMcpServers(env);
    return json(servers.map((s) => ({ ...s, token: s.token ? "***" : null })));
  }
  if (request.method === "POST") {
    const body = await request.json<{ name: string; url: string; token?: string }>();
    if (!body.name || !body.url) return json({ error: "name and url are required" }, 400);
    return json(await mcpServers.addMcpServer(env, body.name, body.url, body.token ?? null), 201);
  }
  if (id && request.method === "DELETE") {
    const ok = await mcpServers.removeMcpServer(env, id);
    return ok ? json({ ok: true }) : json({ error: "not found" }, 404);
  }
  return json({ error: "method not allowed" }, 405);
}

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === "OPTIONS") {
      return new Response(null, {
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-methods": "GET,POST,PATCH,DELETE,OPTIONS",
          "access-control-allow-headers": "authorization,content-type",
        },
      });
    }

    if (pathname === "/health") {
      return json({ ok: true, name: env.APP_NAME, model: env.AI_MODEL, time: new Date().toISOString() });
    }

    const isProtected = pathname.startsWith("/api/") || pathname.startsWith("/mcp");
    if (isProtected && !isAuthorized(request, env)) {
      return unauthorized();
    }

    if (pathname.startsWith("/mcp")) {
      return mcpHandler.fetch(request, env, ctx);
    }

    if (pathname === "/api/chat") return handleChat(request, env);
    if (pathname === "/api/shortcut") return handleShortcut(request, env);
    if (pathname === "/api/session/clear") return handleClearSession(request, env);

    const notesMatch = pathname.match(/^\/api\/notes(?:\/([^/]+))?$/);
    if (notesMatch) return handleNotes(request, env, notesMatch[1]);

    const remindersMatch = pathname.match(/^\/api\/reminders(?:\/([^/]+))?$/);
    if (remindersMatch) return handleReminders(request, env, remindersMatch[1]);

    const mcpServersMatch = pathname.match(/^\/api\/mcp-servers(?:\/([^/]+))?$/);
    if (mcpServersMatch) return handleMcpServers(request, env, mcpServersMatch[1]);

    // Anything else that reached the Worker (run_worker_first didn't already serve a static
    // asset) is a genuine 404 - fall back to the asset handler for a friendly page if present.
    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
