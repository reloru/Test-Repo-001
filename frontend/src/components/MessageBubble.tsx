import type { ChatMessage } from "../types";

export function MessageBubble({ message }: { message: ChatMessage }) {
  const isUser = message.role === "user";
  return (
    <div className={`flex ${isUser ? "justify-end" : "justify-start"}`}>
      <div className="max-w-[85%]">
        <div
          className={
            isUser
              ? "rounded-2xl rounded-br-md bg-accent text-white px-4 py-2.5"
              : "rounded-2xl rounded-bl-md bg-zinc-100 text-zinc-900 dark:bg-zinc-800 dark:text-zinc-100 px-4 py-2.5"
          }
        >
          <p className="whitespace-pre-wrap break-words text-[15px] leading-relaxed">
            {message.content}
          </p>
        </div>
        {!isUser && message.toolsUsed && message.toolsUsed.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1 px-1">
            {[...new Set(message.toolsUsed)].map((tool) => (
              <span
                key={tool}
                className="text-[11px] px-2 py-0.5 rounded-full bg-accent/10 text-accent dark:text-accent-light"
              >
                ⚙ {tool}
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
