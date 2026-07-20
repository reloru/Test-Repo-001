import type { AssistantStatus } from "../types";

interface VoiceButtonProps {
  status: AssistantStatus;
  supported: boolean;
  onStart: () => void;
  onStop: () => void;
  onInterrupt: () => void;
}

/**
 * The big mic button. Tap to listen, tap again to stop; while the assistant is
 * speaking, tapping interrupts the speech.
 */
export function VoiceButton({ status, supported, onStart, onStop, onInterrupt }: VoiceButtonProps) {
  const handleClick = () => {
    if (status === "listening") onStop();
    else if (status === "speaking") onInterrupt();
    else if (status === "idle") onStart();
  };

  const label =
    status === "listening"
      ? "Stop listening"
      : status === "speaking"
        ? "Stop speaking"
        : status === "thinking"
          ? "Thinking"
          : "Start listening";

  return (
    <div className="flex flex-col items-center gap-2">
      <button
        onClick={handleClick}
        disabled={!supported || status === "thinking"}
        aria-label={label}
        className={[
          "relative w-20 h-20 rounded-full grid place-items-center text-white transition-all",
          "disabled:opacity-40 disabled:cursor-not-allowed",
          status === "listening"
            ? "bg-red-500 scale-110 shadow-lg shadow-red-500/40"
            : status === "speaking"
              ? "bg-accent-light shadow-lg shadow-accent/40"
              : "bg-accent hover:bg-accent-dark active:scale-95 shadow-lg shadow-accent/30",
        ].join(" ")}
      >
        {status === "listening" && (
          <span className="absolute inset-0 rounded-full bg-red-500/40 animate-ping" />
        )}
        {status === "speaking" ? (
          // Sound-wave icon while speaking
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" className="relative">
            <path d="M4 10v4" />
            <path d="M8 6v12" />
            <path d="M12 3v18" />
            <path d="M16 6v12" />
            <path d="M20 10v4" />
          </svg>
        ) : (
          // Microphone icon
          <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="relative">
            <path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3z" />
            <path d="M19 10v2a7 7 0 0 1-14 0v-2" />
            <line x1="12" y1="19" x2="12" y2="22" />
          </svg>
        )}
      </button>
      <p className="text-xs text-zinc-400 dark:text-zinc-500 h-4">
        {status === "listening"
          ? "Listening… tap to stop"
          : status === "thinking"
            ? "Thinking…"
            : status === "speaking"
              ? "Speaking… tap to interrupt"
              : supported
                ? "Tap to talk"
                : "Voice input not supported here — type below"}
      </p>
    </div>
  );
}
