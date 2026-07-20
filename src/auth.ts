import type { Env } from "./types";

/** Constant-time string comparison to avoid timing side-channels on the token check. */
function timingSafeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const aBytes = enc.encode(a);
  const bBytes = enc.encode(b);
  if (aBytes.length !== bBytes.length) return false;
  let diff = 0;
  for (let i = 0; i < aBytes.length; i++) diff |= aBytes[i] ^ bBytes[i];
  return diff === 0;
}

/**
 * Single-user personal assistant: one shared bearer token (ASSISTANT_TOKEN secret) gates every
 * API and MCP call. If no secret has been configured yet (fresh deploy), auth is left open so
 * the worker is still reachable for setup - CLAUDE.md documents setting the secret immediately.
 */
export function isAuthorized(request: Request, env: Env): boolean {
  if (!env.ASSISTANT_TOKEN) return true;
  const header = request.headers.get("Authorization") || "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  const url = new URL(request.url);
  const queryToken = url.searchParams.get("token");
  const token = match?.[1] ?? queryToken;
  if (!token) return false;
  return timingSafeEqual(token, env.ASSISTANT_TOKEN);
}

export function unauthorized(): Response {
  return new Response(JSON.stringify({ error: "unauthorized" }), {
    status: 401,
    headers: { "content-type": "application/json" },
  });
}
