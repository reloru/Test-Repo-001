/**
 * Thin wrappers around the Web Speech API.
 *
 * Speech-to-text uses SpeechRecognition (prefixed as webkitSpeechRecognition on
 * Chrome/Android and iOS Safari 14.5+). Where it's unavailable the app falls
 * back to typed input — the UI checks `isSpeechRecognitionSupported()`.
 *
 * Text-to-speech uses speechSynthesis, which is broadly supported. On iOS,
 * speech must be triggered from a user gesture the first time; the app speaks
 * in response to taps, which satisfies that.
 */

// Minimal typings — TS's DOM lib doesn't ship SpeechRecognition types.
interface SpeechRecognitionLike {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
}

type SpeechRecognitionConstructor = new () => SpeechRecognitionLike;

function getRecognitionConstructor(): SpeechRecognitionConstructor | null {
  const w = window as unknown as {
    SpeechRecognition?: SpeechRecognitionConstructor;
    webkitSpeechRecognition?: SpeechRecognitionConstructor;
  };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function isSpeechRecognitionSupported(): boolean {
  return getRecognitionConstructor() !== null;
}

export interface ListenCallbacks {
  onInterim: (transcript: string) => void;
  onFinal: (transcript: string) => void;
  onError: (error: string) => void;
  onEnd: () => void;
}

export interface ListenHandle {
  stop: () => void;
}

/** Start one listening session; resolves transcripts through the callbacks. */
export function startListening(callbacks: ListenCallbacks): ListenHandle | null {
  const Ctor = getRecognitionConstructor();
  if (!Ctor) {
    callbacks.onError("Speech recognition is not supported in this browser.");
    return null;
  }

  const recognition = new Ctor();
  recognition.lang = navigator.language || "en-US";
  recognition.continuous = false;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let finalTranscript = "";

  recognition.onresult = (event) => {
    let interim = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (result.isFinal) {
        finalTranscript += result[0].transcript;
      } else {
        interim += result[0].transcript;
      }
    }
    if (interim) callbacks.onInterim(finalTranscript + interim);
  };

  recognition.onerror = (event) => {
    // "no-speech" and "aborted" are normal user behavior, not real errors.
    if (event.error !== "no-speech" && event.error !== "aborted") {
      callbacks.onError(`Microphone error: ${event.error}`);
    }
  };

  recognition.onend = () => {
    const text = finalTranscript.trim();
    if (text) callbacks.onFinal(text);
    callbacks.onEnd();
  };

  recognition.start();
  return { stop: () => recognition.stop() };
}

export function isSpeechSynthesisSupported(): boolean {
  return "speechSynthesis" in window;
}

export function getVoices(): SpeechSynthesisVoice[] {
  if (!isSpeechSynthesisSupported()) return [];
  return window.speechSynthesis.getVoices();
}

export interface SpeakOptions {
  voiceURI?: string;
  rate?: number;
  onDone?: () => void;
}

export function speak(text: string, options: SpeakOptions = {}): void {
  if (!isSpeechSynthesisSupported()) {
    options.onDone?.();
    return;
  }
  // Cancel anything still playing so replies don't overlap.
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = options.rate ?? 1;

  if (options.voiceURI) {
    const voice = getVoices().find((v) => v.voiceURI === options.voiceURI);
    if (voice) utterance.voice = voice;
  }

  utterance.onend = () => options.onDone?.();
  utterance.onerror = () => options.onDone?.();
  window.speechSynthesis.speak(utterance);
}

export function stopSpeaking(): void {
  if (isSpeechSynthesisSupported()) window.speechSynthesis.cancel();
}
