import type { McpServerRecord } from "../data/mcpServers";

/**
 * Minimal MCP client speaking the "Streamable HTTP" transport (JSON-RPC 2.0 over POST, with
 * either a plain JSON or a single-event text/event-stream response). This is intentionally
 * small: just enough to discover and call tools on a remote MCP server registered via
 * /api/mcp-servers. It does not implement resources, prompts, sampling, or resumable streams.
 * See CLAUDE.md "MCP" for how this fits into the tool-calling loop.
 */

interface JsonRpcResponse<T = unknown> {
  jsonrpc: "2.0";
  id: number | string;
  result?: T;
  error?: { code: number; message: string };
}

async function rpc<T>(
  server: McpServerRecord,
  method: string,
  params: Record<string, unknown>,
  sessionId?: string
): Promise<{ result: T; sessionId?: string }> {
  const headers: Record<string, string> = {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
  };
  if (server.token) headers["authorization"] = `Bearer ${server.token}`;
  if (sessionId) headers["mcp-session-id"] = sessionId;

  const res = await fetch(server.url, {
    method: "POST",
    headers,
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });

  const returnedSession = res.headers.get("mcp-session-id") ?? sessionId;
  const contentType = res.headers.get("content-type") ?? "";

  let body: JsonRpcResponse<T>;
  if (contentType.includes("text/event-stream")) {
    const text = await res.text();
    const dataLine = text.split("\n").find((l) => l.startsWith("data:"));
    body = JSON.parse(dataLine ? dataLine.slice(5).trim() : "{}");
  } else {
    body = await res.json();
  }

  if (body.error) throw new Error(`MCP ${method} error: ${body.error.message}`);
  return { result: body.result as T, sessionId: returnedSession ?? undefined };
}

const TIMEOUT_MS = 8000;

function withTimeout<T>(p: Promise<T>): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(() => reject(new Error("MCP request timed out")), TIMEOUT_MS)),
  ]);
}

export interface RemoteMcpTool {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

export async function listRemoteTools(server: McpServerRecord): Promise<RemoteMcpTool[]> {
  const init = await withTimeout(
    rpc<{ protocolVersion: string }>(server, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "jarvis-assistant", version: "1.0.0" },
    })
  );
  const { result } = await withTimeout(
    rpc<{ tools: RemoteMcpTool[] }>(server, "tools/list", {}, init.sessionId)
  );
  return result.tools ?? [];
}

export async function callRemoteTool(
  server: McpServerRecord,
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const init = await withTimeout(
    rpc<{ protocolVersion: string }>(server, "initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "jarvis-assistant", version: "1.0.0" },
    })
  );
  const { result } = await withTimeout(
    rpc<{ content: unknown }>(server, "tools/call", { name, arguments: args }, init.sessionId)
  );
  return result;
}
