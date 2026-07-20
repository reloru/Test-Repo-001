import type { Env } from "../types";

/** Long-term key/value memory the assistant can write to and recall from across sessions,
 * e.g. "friend's Android quirks", "preferred alarm sound", "home address". */
export interface MemoryEntry {
  key: string;
  value: string;
  updated_at: string;
}

export async function rememberFact(env: Env, key: string, value: string): Promise<MemoryEntry> {
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO memory (key, value, created_at, updated_at) VALUES (?1, ?2, ?3, ?3)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`
  )
    .bind(key, value, now)
    .run();
  return { key, value, updated_at: now };
}

export async function recallFacts(env: Env, query?: string): Promise<MemoryEntry[]> {
  if (query) {
    const { results } = await env.DB.prepare(
      `SELECT key, value, updated_at FROM memory WHERE key LIKE ?1 OR value LIKE ?1 ORDER BY updated_at DESC LIMIT 25`
    )
      .bind(`%${query}%`)
      .all<MemoryEntry>();
    return results;
  }
  const { results } = await env.DB.prepare(
    `SELECT key, value, updated_at FROM memory ORDER BY updated_at DESC LIMIT 50`
  ).all<MemoryEntry>();
  return results;
}

export async function forgetFact(env: Env, key: string): Promise<boolean> {
  const res = await env.DB.prepare(`DELETE FROM memory WHERE key = ?1`).bind(key).run();
  return (res.meta.changes ?? 0) > 0;
}
