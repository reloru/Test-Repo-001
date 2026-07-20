import { useEffect, useState } from "react";
import type { Settings } from "../types";
import { getVoices, isSpeechSynthesisSupported } from "../lib/speech";

interface SettingsPanelProps {
  open: boolean;
  settings: Settings;
  onChange: (settings: Settings) => void;
  onClose: () => void;
}

export function SettingsPanel({ open, settings, onChange, onClose }: SettingsPanelProps) {
  const [voices, setVoices] = useState<SpeechSynthesisVoice[]>([]);

  // Voices load asynchronously in most browsers.
  useEffect(() => {
    if (!open || !isSpeechSynthesisSupported()) return;
    const load = () => setVoices(getVoices());
    load();
    window.speechSynthesis.addEventListener("voiceschanged", load);
    return () => window.speechSynthesis.removeEventListener("voiceschanged", load);
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
      <button
        aria-label="Close settings"
        className="absolute inset-0 bg-black/50"
        onClick={onClose}
      />
      <div className="relative w-full sm:max-w-md bg-white dark:bg-zinc-900 rounded-t-2xl sm:rounded-2xl p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] space-y-5">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold text-zinc-900 dark:text-zinc-100">Settings</h2>
          <button
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-full text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        </div>

        {/* Theme */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-zinc-700 dark:text-zinc-300">Dark mode</span>
          <ToggleSwitch
            checked={settings.theme === "dark"}
            onChange={(on) => onChange({ ...settings, theme: on ? "dark" : "light" })}
          />
        </div>

        {/* Speak replies */}
        <div className="flex items-center justify-between">
          <span className="text-sm text-zinc-700 dark:text-zinc-300">Read replies aloud</span>
          <ToggleSwitch
            checked={settings.speakReplies}
            onChange={(on) => onChange({ ...settings, speakReplies: on })}
          />
        </div>

        {/* Voice picker */}
        {voices.length > 0 && (
          <label className="block space-y-1.5">
            <span className="text-sm text-zinc-700 dark:text-zinc-300">Voice</span>
            <select
              value={settings.voiceURI}
              onChange={(e) => onChange({ ...settings, voiceURI: e.target.value })}
              className="w-full rounded-lg border border-zinc-300 dark:border-zinc-700 bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100 px-3 py-2 text-sm"
            >
              <option value="">System default</option>
              {voices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang})
                </option>
              ))}
            </select>
          </label>
        )}

        {/* Speech rate */}
        <label className="block space-y-1.5">
          <span className="text-sm text-zinc-700 dark:text-zinc-300">
            Speaking speed: {settings.speechRate.toFixed(1)}×
          </span>
          <input
            type="range"
            min="0.5"
            max="2"
            step="0.1"
            value={settings.speechRate}
            onChange={(e) => onChange({ ...settings, speechRate: Number(e.target.value) })}
            className="w-full accent-accent"
          />
        </label>

        <p className="text-xs text-zinc-400 dark:text-zinc-500 leading-relaxed">
          Conversations are stored on this device and in your private assistant
          session. Use the reset button in the header to start fresh.
        </p>
      </div>
    </div>
  );
}

function ToggleSwitch({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (on: boolean) => void;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className={`w-11 h-6 rounded-full transition-colors relative ${
        checked ? "bg-accent" : "bg-zinc-300 dark:bg-zinc-700"
      }`}
    >
      <span
        className={`absolute top-0.5 w-5 h-5 rounded-full bg-white transition-transform ${
          checked ? "translate-x-[22px]" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}
