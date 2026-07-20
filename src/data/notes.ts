import type { Env } from "../types";

export interface Note {
  id: string;
  title: string;
  body: string;
  created_at: string;
  updated_at: string;
}

export async function listNotes(env: Env, query?: string): Promise<Note[]> {
  if (query) {
    const { results } = await env.DB.prepare(
      `SELECT * FROM notes WHERE title LIKE ?1 OR body LIKE ?1 ORDER BY updated_at DESC LIMIT 50`
    )
      .bind(`%${query}%`)
      .all<Note>();
    return results;
  }
  const { results } = await env.DB.prepare(
    `SELECT * FROM notes ORDER BY updated_at DESC LIMIT 50`
  ).all<Note>();
  return results;
}

export async function getNote(env: Env, id: string): Promise<Note | null> {
  return env.DB.prepare(`SELECT * FROM notes WHERE id = ?1`).bind(id).first<Note>();
}

export async function createNote(env: Env, title: string, body: string): Promise<Note> {
  const id = crypto.randomUUID();
  const now = new Date().toISOString();
  await env.DB.prepare(
    `INSERT INTO notes (id, title, body, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?4)`
  )
    .bind(id, title, body, now)
    .run();
  return { id, title, body, created_at: now, updated_at: now };
}

export async function updateNote(
  env: Env,
  id: string,
  patch: { title?: string; body?: string }
): Promise<Note | null> {
  const existing = await getNote(env, id);
  if (!existing) return null;
  const title = patch.title ?? existing.title;
  const body = patch.body ?? existing.body;
  const now = new Date().toISOString();
  await env.DB.prepare(`UPDATE notes SET title = ?1, body = ?2, updated_at = ?3 WHERE id = ?4`)
    .bind(title, body, now, id)
    .run();
  return { ...existing, title, body, updated_at: now };
}

export async function deleteNote(env: Env, id: string): Promise<boolean> {
  const res = await env.DB.prepare(`DELETE FROM notes WHERE id = ?1`).bind(id).run();
  return (res.meta.changes ?? 0) > 0;
}
