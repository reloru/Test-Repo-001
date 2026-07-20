import { useEffect, useRef } from "react";
import type { AssistantStatus, ChatMessage } from "../types";
import { MessageBubble } from "./MessageBubble";

interface ConversationViewProps {
  messages: ChatMessage[];
  status: AssistantStatus;
  interimTranscript: string;
}

export function ConversationView({ messages, status, interimTranscript }: ConversationViewProps) {
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, interimTranscript, status]);

  return (
    <div className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
      {messages.length === 0 && status === "idle" && (
        <div className="h-full grid place-items-center text-center">
          <div className="text-zinc-400 dark:text-zinc-500 space-y-2 max-w-xs">
            <p className="text-4xl">👋</p>
            <p className="text-lg font-medium text-zinc-600 dark:text-zinc-300">
              Hi, I'm Aura
            </p>
            <p className="text-sm leading-relaxed">
              Tap the microphone and ask me anything — the weather, the time, or
              tell me to remember a note for you.
            </p>
          </div>
        </div>
      )}

      {messages.map((m) => (
        <MessageBubble key={m.id} message={m} />
      ))}

      {interimTranscript && (
        <div className="flex justify-end">
          <div className="max-w-[85%] rounded-2xl rounded-br-md bg-accent/60 text-white px-4 py-2.5 italic">
            {interimTranscript}
          </div>
        </div>
      )}

      {status === "thinking" && (
        <div className="flex justify-start">
          <div className="rounded-2xl rounded-bl-md bg-zinc-100 dark:bg-zinc-800 px-4 py-3 flex gap-1.5">
            <span className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce [animation-delay:0ms]" />
            <span className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce [animation-delay:150ms]" />
            <span className="w-2 h-2 rounded-full bg-zinc-400 animate-bounce [animation-delay:300ms]" />
          </div>
        </div>
      )}

      <div ref={bottomRef} />
    </div>
  );
}
