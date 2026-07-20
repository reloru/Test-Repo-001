import type { Env, ToolResult } from "../types";
import * as notes from "../data/notes";
import * as reminders from "../data/reminders";
import * as memory from "../data/memory";

/**
 * Built-in tool implementations. Kept as plain functions (not bound to any one schema format)
 * so both the Workers AI tool-calling loop (agent/session-agent.ts, JSON-schema tools) and the
 * MCP server (mcp/server.ts, zod tools) can call the exact same logic without duplicating it.
 */

export async function createNote(env: Env, args: { title: string; body?: string }): Promise<ToolResult> {
  const note = await notes.createNote(env, args.title, args.body ?? "");
  return { content: note };
}

export async function listNotes(env: Env, args: { query?: string }): Promise<ToolResult> {
  const results = await notes.listNotes(env, args.query);
  return { content: results };
}

export async function updateNote(
  env: Env,
  args: { id: string; title?: string; body?: string }
): Promise<ToolResult> {
  const note = await notes.updateNote(env, args.id, { title: args.title, body: args.body });
  if (!note) return { content: { error: "note not found" } };
  return { content: note };
}

export async function deleteNote(env: Env, args: { id: string }): Promise<ToolResult> {
  const ok = await notes.deleteNote(env, args.id);
  return { content: { deleted: ok } };
}

export async function createReminder(
  env: Env,
  args: { text: string; due_at?: string }
): Promise<ToolResult> {
  const reminder = await reminders.createReminder(env, args.text, args.due_at ?? null);
  return { content: reminder };
}

export async function listReminders(env: Env, _args: Record<string, never>): Promise<ToolResult> {
  const results = await reminders.listReminders(env);
  return { content: results };
}

export async function deleteReminder(env: Env, args: { id: string }): Promise<ToolResult> {
  const ok = await reminders.deleteReminder(env, args.id);
  return { content: { deleted: ok } };
}

export async function rememberFact(
  env: Env,
  args: { key: string; value: string }
): Promise<ToolResult> {
  const entry = await memory.rememberFact(env, args.key, args.value);
  return { content: entry };
}

export async function recallFacts(env: Env, args: { query?: string }): Promise<ToolResult> {
  const results = await memory.recallFacts(env, args.query);
  return { content: results };
}

export async function forgetFact(env: Env, args: { key: string }): Promise<ToolResult> {
  const ok = await memory.forgetFact(env, args.key);
  return { content: { forgotten: ok } };
}

/**
 * The one tool that doesn't touch D1 at all: it asks the CLIENT (PWA / Android app / iOS
 * Shortcut) to perform a real on-device action the Worker has no access to. See CLAUDE.md
 * "Device actions" for the full list of action types and how each platform executes them.
 */
export async function deviceAction(
  env: Env,
  args: {
    type: "open_app" | "open_settings" | "set_alarm" | "set_timer" | "create_note" | "open_url";
    target?: string;
    hour?: number;
    minute?: number;
    seconds?: number;
    label?: string;
    title?: string;
    body?: string;
    url?: string;
  }
): Promise<ToolResult> {
  const params: Record<string, unknown> = {};
  if (args.hour !== undefined) params.hour = args.hour;
  if (args.minute !== undefined) params.minute = args.minute;
  if (args.seconds !== undefined) params.seconds = args.seconds;
  if (args.label !== undefined) params.label = args.label;
  if (args.title !== undefined) params.title = args.title;
  if (args.body !== undefined) params.body = args.body;
  if (args.url !== undefined) params.url = args.url;

  return {
    content: { requested: true, type: args.type, target: args.target ?? null },
    deviceAction: { type: args.type, target: args.target, params },
  };
}
