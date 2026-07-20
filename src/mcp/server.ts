import { McpAgent } from "agents/mcp";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { Env } from "../types";
import { TOOL_SPECS } from "../tools/specs";

/**
 * Exposes every built-in tool (tools/specs.ts) over MCP, so any MCP client - Claude Desktop,
 * the Claude mobile app, another agent - can use Jarvis's notes/reminders/memory/device-action
 * tools remotely. Authentication is handled upstream in index.ts (shared bearer token), not via
 * MCP OAuth, since this is a single-user personal server. See CLAUDE.md "MCP" for the server URL
 * and client setup instructions.
 */
export class JarvisMCP extends McpAgent<Env> {
  server = new McpServer({ name: "jarvis-assistant", version: "1.0.0" });

  async init() {
    for (const spec of TOOL_SPECS) {
      this.server.tool(spec.name, spec.description, spec.schema.shape, async (args: unknown) => {
        const result = await spec.execute(this.env, args as never);
        return {
          content: [
            { type: "text" as const, text: JSON.stringify(result.content ?? { ok: true }) },
          ],
        };
      });
    }
  }
}
