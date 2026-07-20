export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: number;
  /** Tools the assistant used to answer (shown as chips under the bubble). */
  toolsUsed?: string[];
}

export type AssistantStatus = "idle" | "listening" | "thinking" | "speaking";

export interface Settings {
  theme: "dark" | "light";
  /** Read replies aloud with text-to-speech. */
  speakReplies: boolean;
  /** Voice URI of the preferred speechSynthesis voice ("" = system default). */
  voiceURI: string;
  /** TTS speaking rate (0.5–2). */
  speechRate: number;
}

export const DEFAULT_SETTINGS: Settings = {
  theme: "dark",
  speakReplies: true,
  voiceURI: "",
  speechRate: 1,
};
