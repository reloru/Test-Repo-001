import type { Env } from "./types";

/**
 * Fixed-window rate limiter backed by KV, keyed by client IP.
 * KV is eventually consistent, so this is a soft limit — good enough to stop
 * abuse of the AI endpoint, not a hard billing guarantee.
 */
export async function checkRateLimit(
  env: Env,
  request: Request,
): Promise<{ allowed: boolean; remaining: number }> {
  const limit = parseInt(env.RATE_LIMIT_PER_MINUTE, 10) || 20;
  const ip = request.headers.get("CF-Connecting-IP") ?? "unknown";
  const windowStart = Math.floor(Date.now() / 60_000);
  const key = `ratelimit:${ip}:${windowStart}`;

  const current = parseInt((await env.ASSISTANT_KV.get(key)) ?? "0", 10);
  if (current >= limit) {
    return { allowed: false, remaining: 0 };
  }

  // Keys expire on their own two windows later; no cleanup needed.
  await env.ASSISTANT_KV.put(key, String(current + 1), { expirationTtl: 120 });
  return { allowed: true, remaining: limit - current - 1 };
}
