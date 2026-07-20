import type { Env } from "../types";

/** A registered external MCP server whose tools should be made available to the agent loop.
 * See CLAUDE.md "MCP" section for how these are added/managed. */
export interface McpServerRecord {
  id: string;
  name: string;
  url: string;
  token: string | null;
  enabled: number;
  created_at: string;
}

export async function listMcpServers(env: Env): Promise<McpServerRecord[]> {
  const { results } = await env.DB.prepare(
    `SELECT * FROM mcp_servers ORDER BY created_at ASC`
  ).all<McpServerRecord>();
  return results;
}

export async function addMcpServer(
  env: Env,
  name: string,
  url: string,
  token: string | null
): Promise<McpServerRecord> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO mcp_servers (id, name, url, token, enabled, created_at) VALUES (?1, ?2, ?3, ?4, 1, ?5)`
  )
    .bind(id, name, url, token, now)
    .run();
  return { id, name, url, token, enabled: 1, created_at: now };
}

export async function removeMcpServer(env: Env, id: string): Promise<boolean> {
  const res = await env.DB.prepare(`DELETE FROM mcp_servers WHERE id = ?1`).bind(id).run();
  return (res.meta.changes ?? 0) > 0;
}

export async function setMcpServerEnabled(
  env: Env,
  id: string,
  enabled: boolean
): Promise<void> {
  await env.DB.prepare(`UPDATE mcp_servers SET enabled = ?1 WHERE id = ?2`)
    .bind(enabled ? 1 : 0, id)
    .run();
}
