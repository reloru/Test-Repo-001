import { tool, jsonSchema, type ToolSet } from "ai";
import type { Env, DeviceAction } from "../types";
import { TOOL_SPECS } from "./specs";
import { listMcpServers } from "../data/mcpServers";
import type { McpServerRecord } from "../data/mcpServers";
import { listRemoteTools, callRemoteTool } from "../mcp/client";
import type { RemoteMcpTool } from "../mcp/client";

const REMOTE_TOOL_CACHE_TTL_SECONDS = 300;

function slugify(input: string): string {
  return input.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
}

async function getRemoteTools(env: Env, server: McpServerRecord): Promise<RemoteMcpTool[]> {
  const cacheKey = `mcp_tools:${server.id}`;
  const cached = await env.JARVIS_KV.get(cacheKey, "json");
  if (cached) return cached as RemoteMcpTool[];
  try {
    const tools = await listRemoteTools(server);
    await env.JARVIS_KV.put(cacheKey, JSON.stringify(tools), {
      expirationTtl: REMOTE_TOOL_CACHE_TTL_SECONDS,
    });
    return tools;
  } catch (err) {
    console.error(`Failed to list tools from MCP server "${server.name}":`, err);
    return [];
  }
}

/**
 * Builds the full AI-SDK ToolSet for one agent turn: every built-in tool from tools/specs.ts,
 * plus (best-effort, cached) every tool exposed by registered external MCP servers. Any
 * `deviceAction` a tool produces is pushed into `deviceActions` as a side effect so the caller
 * can surface it to the client alongside the model's text reply.
 */
export async function buildToolSet(env: Env, deviceActions: DeviceAction[]): Promise<ToolSet> {
  const tools: ToolSet = {};

  for (const spec of TOOL_SPECS) {
    tools[spec.name] = tool({
      description: spec.description,
      inputSchema: spec.schema,
      execute: async (args: unknown) => {
        const result = await spec.execute(env, args as never);
        if (result.deviceAction) deviceActions.push(result.deviceAction);
        return result.content;
      },
    });
  }

  const servers = (await listMcpServers(env)).filter((s) => s.enabled);
  for (const server of servers) {
    const remoteTools = await getRemoteTools(env, server);
    const prefix = `ext_${slugify(server.name)}_`;
    for (const rt of remoteTools) {
      const localName = `${prefix}${slugify(rt.name)}`.slice(0, 63);
      tools[localName] = tool({
        description: `[via MCP server "${server.name}"] ${rt.description ?? rt.name}`,
        inputSchema: jsonSchema(rt.inputSchema as never),
        execute: async (args: unknown) => {
          try {
            return await callRemoteTool(server, rt.name, args as Record<string, unknown>);
          } catch (err) {
            return { error: `Remote tool call failed: ${(err as Error).message}` };
          }
        },
      });
    }
  }

  return tools;
}
