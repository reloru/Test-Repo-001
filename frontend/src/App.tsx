import { useEffect, useState } from "react";
import { Header } from "./components/Header";
import { ConversationView } from "./components/ConversationView";
import { VoiceButton } from "./components/VoiceButton";
import { TextInput } from "./components/TextInput";
import { SettingsPanel } from "./components/SettingsPanel";
import { useAssistant } from "./hooks/useAssistant";
import { isSpeechRecognitionSupported } from "./lib/speech";
import { loadSettings, saveSettings } from "./lib/storage";
import type { Settings } from "./types";

export default function App() {
  const [settings, setSettings] = useState<Settings>(() => loadSettings());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const speechSupported = isSpeechRecognitionSupported();

  const {
    messages,
    status,
    interimTranscript,
    error,
    submitText,
    startVoiceInput,
    stopVoiceInput,
    interruptSpeaking,
    clearConversation,
  } = useAssistant(settings);

  // Apply the theme class to <html> so Tailwind dark: styles activate.
  useEffect(() => {
    document.documentElement.classList.toggle("dark", settings.theme === "dark");
    saveSettings(settings);
  }, [settings]);

  return (
    <div className="h-dvh flex flex-col bg-white dark:bg-zinc-950">
      <Header
        onOpenSettings={() => setSettingsOpen(true)}
        onClearConversation={() => void clearConversation()}
      />

      <ConversationView
        messages={messages}
        status={status}
        interimTranscript={interimTranscript}
      />

      {error && (
        <p className="px-4 pb-2 text-center text-sm text-red-500" role="alert">
          {error}
        </p>
      )}

      <footer className="px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-2 space-y-3 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex justify-center">
          <VoiceButton
            status={status}
            supported={speechSupported}
            onStart={startVoiceInput}
            onStop={stopVoiceInput}
            onInterrupt={interruptSpeaking}
          />
        </div>
        <TextInput
          disabled={status === "thinking" || status === "listening"}
          onSubmit={(text) => void submitText(text)}
        />
      </footer>

      <SettingsPanel
        open={settingsOpen}
        settings={settings}
        onChange={setSettings}
        onClose={() => setSettingsOpen(false)}
      />
    </div>
  );
}
