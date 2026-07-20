import { z } from "zod";
import type { Env, ToolResult } from "../types";
import * as core from "./core";

/**
 * Single source of truth for every built-in tool: a zod schema (used both as the AI SDK
 * `inputSchema` for the tool-calling loop, and as the MCP `server.tool()` raw shape via
 * `.shape`) plus the execute function from tools/core.ts. Adding a new tool means adding one
 * entry here - it automatically becomes available to the agent loop AND to MCP clients.
 */
// The array below deliberately erases each tool's specific arg type (via the cast in `spec()`)
// so a heterogeneous list of tools can share one type. Each `execute` is still constructed
// against its own precise zod schema at the call site, so this is safe in practice.
export interface ToolSpec {
  name: string;
  description: string;
  schema: z.ZodObject<z.ZodRawShape>;
  execute: (env: Env, args: never) => Promise<ToolResult>;
}

function spec<S extends z.ZodRawShape>(
  name: string,
  description: string,
  schema: z.ZodObject<S>,
  execute: (env: Env, args: z.infer<z.ZodObject<S>>) => Promise<ToolResult>
): ToolSpec {
  return {
    name,
    description,
    schema: schema as z.ZodObject<z.ZodRawShape>,
    execute: execute as unknown as (env: Env, args: never) => Promise<ToolResult>,
  };
}

export const TOOL_SPECS: ToolSpec[] = [
  spec(
    "create_note",
    "Create a new note with a title and body. Use for anything the user asks to write down, remember as text, or draft.",
    z.object({ title: z.string().describe("Short title for the note"), body: z.string().optional().describe("Note content") }),
    core.createNote
  ),
  spec(
    "list_notes",
    "List or search the user's saved notes.",
    z.object({ query: z.string().optional().describe("Optional search text") }),
    core.listNotes
  ),
  spec(
    "update_note",
    "Edit an existing note's title and/or body by id.",
    z.object({ id: z.string(), title: z.string().optional(), body: z.string().optional() }),
    core.updateNote
  ),
  spec(
    "delete_note",
    "Delete a note by id.",
    z.object({ id: z.string() }),
    core.deleteNote
  ),
  spec(
    "create_reminder",
    "Save a reminder the assistant should track. Optionally attach a due date/time (ISO 8601). This does NOT set a native phone alarm - use device_action for that.",
    z.object({ text: z.string(), due_at: z.string().optional().describe("ISO 8601 datetime") }),
    core.createReminder
  ),
  spec(
    "list_reminders",
    "List the user's pending reminders.",
    z.object({}),
    (env) => core.listReminders(env, {})
  ),
  spec(
    "delete_reminder",
    "Delete/complete a reminder by id.",
    z.object({ id: z.string() }),
    core.deleteReminder
  ),
  spec(
    "remember_fact",
    "Store a durable fact about the user for later personalization (e.g. key 'home_wifi_name' -> value 'Nest-2.4'). Use short snake_case keys.",
    z.object({ key: z.string(), value: z.string() }),
    core.rememberFact
  ),
  spec(
    "recall_facts",
    "Recall previously remembered facts about the user, optionally filtered by a search term.",
    z.object({ query: z.string().optional() }),
    core.recallFacts
  ),
  spec(
    "forget_fact",
    "Delete a previously remembered fact by key.",
    z.object({ key: z.string() }),
    core.forgetFact
  ),
  spec(
    "device_action",
    "Request that the user's phone perform ONE real, on-device action the assistant cannot do itself over the network. ALWAYS use this for 'set an alarm', 'set a timer', 'open <app>', 'open <x> settings', or 'add to my notes app'. Call this AT MOST ONCE per user request, then immediately give a short confirmation reply - do not call it again to check the result, it has no result to check. For set_alarm use hour/minute/label. For set_timer use seconds/label. For create_note use title/body (writes to the PHONE's own Notes app - distinct from the create_note tool, which saves in Jarvis's own memory). For open_url use url. For open_app/open_settings, target is a lowercase well-known id such as 'safari'|'camera'|'clock'|'maps'|'calendar'|'wifi'|'bluetooth'|'notifications'|'display'|'battery'|'general'.",
    z.object({
      type: z.enum(["open_app", "open_settings", "set_alarm", "set_timer", "create_note", "open_url"]),
      target: z.string().optional().describe("For open_app/open_settings: a lowercase app or settings pane id"),
      hour: z.number().int().min(0).max(23).optional().describe("For set_alarm"),
      minute: z.number().int().min(0).max(59).optional().describe("For set_alarm"),
      seconds: z.number().int().positive().optional().describe("For set_timer"),
      label: z.string().optional().describe("For set_alarm/set_timer"),
      title: z.string().optional().describe("For create_note"),
      body: z.string().optional().describe("For create_note"),
      url: z.string().optional().describe("For open_url"),
    }),
    core.deviceAction
  ),
];

export function findToolSpec(name: string): ToolSpec | undefined {
  return TOOL_SPECS.find((t) => t.name === name);
}
