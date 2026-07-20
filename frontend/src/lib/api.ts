/**
 * API client for the assistant Worker.
 *
 * Locally, Vite proxies /api to wrangler dev, so the base is "".
 * In production, set VITE_API_BASE_URL to the deployed Worker URL
 * (e.g. https://assistant-worker.your-subdomain.workers.dev).
 */
const API_BASE: string = import.meta.env.VITE_API_BASE_URL ?? "";

export interface ChatApiResponse {
  reply: string;
  toolsUsed: string[];
}

export async function sendChatMessage(
  sessionId: string,
  message: string,
): Promise<ChatApiResponse> {
  const res = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ sessionId, message }),
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed (${res.status})`);
  }
  return (await res.json()) as ChatApiResponse;
}

export async function resetSession(sessionId: string): Promise<void> {
  await fetch(`${API_BASE}/api/session?sessionId=${encodeURIComponent(sessionId)}`, {
    method: "DELETE",
  }).catch(() => {
    // A failed remote reset is fine — the client rotates its session ID anyway,
    // which points it at a brand-new Durable Object.
  });
}
