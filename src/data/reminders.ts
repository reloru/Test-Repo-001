import type { Env } from "../types";

export interface Reminder {
  id: string;
  text: string;
  due_at: string | null;
  fired: number;
  created_at: string;
}

export async function listReminders(env: Env, includeFired = false): Promise<Reminder[]> {
  const sql = includeFired
    ? `SELECT * FROM reminders ORDER BY due_at IS NULL, due_at ASC LIMIT 100`
    : `SELECT * FROM reminders WHERE fired = 0 ORDER BY due_at IS NULL, due_at ASC LIMIT 100`;
  const { results } = await env.DB.prepare(sql).all<Reminder>();
  return results;
}

export async function createReminder(
  env: Env,
  text: string,
  dueAt: string | null
): Promise<Reminder> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO reminders (id, text, due_at, fired, created_at) VALUES (?1, ?2, ?3, 0, ?4)`
  )
    .bind(id, text, dueAt, now)
    .run();
  return { id, text, due_at: dueAt, fired: 0, created_at: now };
}

export async function markReminderFired(env: Env, id: string): Promise<void> {
  await env.DB.prepare(`UPDATE reminders SET fired = 1 WHERE id = ?1`).bind(id).run();
}

export async function deleteReminder(env: Env, id: string): Promise<boolean> {
  const res = await env.DB.prepare(`DELETE FROM reminders WHERE id = ?1`).bind(id).run();
  return (res.meta.changes ?? 0) > 0;
}
