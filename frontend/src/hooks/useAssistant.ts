import { useCallback, useEffect, useRef, useState } from "react";
import type { AssistantStatus, ChatMessage, Settings } from "../types";
import { sendChatMessage, resetSession } from "../lib/api";
import {
  startListening,
  stopSpeaking,
  speak,
  type ListenHandle,
} from "../lib/speech";
import {
  getSessionId,
  resetSessionId,
  loadMessages,
  saveMessages,
  clearMessages,
} from "../lib/storage";

/**
 * Drives the whole conversation loop:
 *   idle -> listening (mic) -> thinking (API call) -> speaking (TTS) -> idle
 * Typed input skips the listening phase and enters at "thinking".
 */
export function useAssistant(settings: Settings) {
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadMessages());
  const [status, setStatus] = useState<AssistantStatus>("idle");
  const [interimTranscript, setInterimTranscript] = useState("");
  const [error, setError] = useState<string | null>(null);

  const listenHandle = useRef<ListenHandle | null>(null);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  useEffect(() => {
    saveMessages(messages);
  }, [messages]);

  const appendMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => [...prev, msg]);
  }, []);

  const submitText = useCallback(
    async (text: string) => {
      const trimmed = text.trim();
      if (!trimmed) return;

      setError(null);
      appendMessage({
        id: crypto.randomUUID(),
        role: "user",
        content: trimmed,
        timestamp: Date.now(),
      });
      setStatus("thinking");

      try {
        const { reply, toolsUsed } = await sendChatMessage(getSessionId(), trimmed);
        appendMessage({
          id: crypto.randomUUID(),
          role: "assistant",
          content: reply,
          timestamp: Date.now(),
          toolsUsed,
        });

        if (settingsRef.current.speakReplies) {
          setStatus("speaking");
          speak(reply, {
            voiceURI: settingsRef.current.voiceURI,
            rate: settingsRef.current.speechRate,
            onDone: () => setStatus("idle"),
          });
        } else {
          setStatus("idle");
        }
      } catch (err) {
        setStatus("idle");
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    },
    [appendMessage],
  );

  const startVoiceInput = useCallback(() => {
    if (status === "listening") return;
    stopSpeaking();
    setError(null);
    setInterimTranscript("");
    setStatus("listening");

    listenHandle.current = startListening({
      onInterim: (t) => setInterimTranscript(t),
      onFinal: (t) => {
        setInterimTranscript("");
        void submitText(t);
      },
      onError: (message) => {
        setError(message);
        setStatus("idle");
      },
      onEnd: () => {
        setInterimTranscript("");
        // If no final transcript arrived, onFinal never fired — go back to idle.
        setStatus((s) => (s === "listening" ? "idle" : s));
      },
    });

    if (!listenHandle.current) setStatus("idle");
  }, [status, submitText]);

  const stopVoiceInput = useCallback(() => {
    listenHandle.current?.stop();
  }, []);

  const interruptSpeaking = useCallback(() => {
    stopSpeaking();
    setStatus("idle");
  }, []);

  const clearConversation = useCallback(async () => {
    stopSpeaking();
    const oldSessionId = getSessionId();
    resetSessionId();
    clearMessages();
    setMessages([]);
    setStatus("idle");
    setError(null);
    await resetSession(oldSessionId);
  }, []);

  return {
    messages,
    status,
    interimTranscript,
    error,
    submitText,
    startVoiceInput,
    stopVoiceInput,
    interruptSpeaking,
    clearConversation,
  };
}
