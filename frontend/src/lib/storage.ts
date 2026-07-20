import type { ChatMessage, Settings } from "../types";
import { DEFAULT_SETTINGS } from "../types";

const SESSION_KEY = "aura.sessionId";
const SETTINGS_KEY = "aura.settings";
const MESSAGES_KEY = "aura.messages";

/** Stable per-device session ID; the backend keys the Durable Object on it. */
export function getSessionId(): string {
  let id = localStorage.getItem(SESSION_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(SESSION_KEY, id);
  }
  return id;
}

export function resetSessionId(): string {
  const id = crypto.randomUUID();
  localStorage.setItem(SESSION_KEY, id);
  return id;
}

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return { ...DEFAULT_SETTINGS, ...(JSON.parse(raw) as Partial<Settings>) };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: Settings): void {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
}

/** Local message cache so history renders instantly (and offline). */
export function loadMessages(): ChatMessage[] {
  try {
    return JSON.parse(localStorage.getItem(MESSAGES_KEY) ?? "[]") as ChatMessage[];
  } catch {
    return [];
  }
}

export function saveMessages(messages: ChatMessage[]): void {
  localStorage.setItem(MESSAGES_KEY, JSON.stringify(messages.slice(-100)));
}

export function clearMessages(): void {
  localStorage.removeItem(MESSAGES_KEY);
}
