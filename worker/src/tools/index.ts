import type Anthropic from "@anthropic-ai/sdk";
import type { Env } from "../types";
import { datetimeTool } from "./datetime";
import { weatherTool } from "./weather";
import { saveNoteTool, listNotesTool } from "./notes";

/** Everything a tool implementation gets access to at execution time. */
export interface ToolContext {
  env: Env;
  sessionId: string;
}

/**
 * A tool the assistant can call. `definition` is the JSON-schema description
 * sent to Claude; `execute` runs server-side when Claude requests it.
 *
 * To add a new tool (calendar, reminders, smart home, web search, ...):
 *   1. Create a file in this directory exporting an AssistantTool.
 *   2. Add it to the `tools` array below.
 * Nothing else needs to change — the agent loop picks it up automatically.
 */
export interface AssistantTool {
  definition: Anthropic.Tool;
  execute: (input: Record<string, unknown>, ctx: ToolContext) => Promise<string>;
}

const tools: AssistantTool[] = [datetimeTool, weatherTool, saveNoteTool, listNotesTool];

export function getToolDefinitions(): Anthropic.Tool[] {
  return tools.map((t) => t.definition);
}

export async function executeTool(
  name: string,
  input: Record<string, unknown>,
  ctx: ToolContext,
): Promise<{ result: string; isError: boolean }> {
  const tool = tools.find((t) => t.definition.name === name);
  if (!tool) {
    return { result: `Error: unknown tool "${name}"`, isError: true };
  }
  try {
    return { result: await tool.execute(input, ctx), isError: false };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return { result: `Error executing ${name}: ${message}`, isError: true };
  }
}
