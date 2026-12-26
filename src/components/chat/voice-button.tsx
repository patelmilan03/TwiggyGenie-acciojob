"use client";

import { useEffect, useRef, useState } from "react";
import { stopSpeaking } from "./speech";
import { readTab, writeTab } from "./storage";

/** The parts of the browser's speech API we use. TypeScript doesn't ship types for it. */
type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

const LANGUAGES = { "en-IN": "EN", "hi-IN": "हिं" } as const;
type Language = keyof typeof LANGUAGES;
const LANGUAGE_KEY = "genie-voice-language";

const PROBLEMS: Record<string, string> = {
  "not-allowed": "Allow the microphone for this site to order by voice.",
  "no-speech": "I didn't hear anything. Tap the microphone and try again.",
  "audio-capture": "No microphone was found.",
};

type Props = { onText: (text: string) => void; onDone: (text: string) => void };

/**
 * Voice ordering with the browser's own speech recognition, which is free and
 * needs no key. It is hidden in browsers that don't have it, such as Firefox.
 */
export function VoiceButton({ onText, onDone }: Props) {
  const [language, setLanguage] = useState<Language>(() => readTab<Language>(LANGUAGE_KEY) ?? "en-IN");
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<string>();
  const active = useRef<Recognition | null>(null);
  useEffect(() => () => active.current?.abort(), []);

  const speech = window as unknown as SpeechWindow;
  const Recognizer = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  if (!Recognizer || process.env.NEXT_PUBLIC_VOICE === "off") return null;

  function toggle() {
    if (listening) {
      active.current?.stop();
      return;
    }
    stopSpeaking(); // or the microphone would hear Genie
    const recognition = new Recognizer!();
    let heard = "";
    recognition.lang = language;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0].transcript).join(" ");
      onText(heard);
    };
    recognition.onerror = ({ error }) => setProblem(PROBLEMS[error] ?? "Voice isn't working right now. You can type instead.");
    recognition.onend = () => {
      active.current = null;
      setListening(false);
      if (heard.trim()) onDone(heard);
    };
    active.current = recognition;
    setProblem(undefined);
    setListening(true);
    recognition.start();
  }

  function switchLanguage() {
    const next: Language = language === "en-IN" ? "hi-IN" : "en-IN";
    writeTab(LANGUAGE_KEY, next);
    setLanguage(next);
  }

  return (
    <div className="relative flex shrink-0">
      {problem && (
        <p role="alert" className="absolute right-0 bottom-full mb-2 w-56 rounded-lg bg-ink px-3 py-2 text-sm text-paper">
          {problem}
        </p>
      )}
      <button
        type="button"
        aria-pressed={listening}
        aria-label={listening ? "Stop listening" : "Order by voice"}
        onClick={toggle}
        className={`grid min-h-12 w-12 place-items-center rounded-l-lg border ${listening ? "border-chilli bg-chilli text-white" : "border-line bg-card hover:border-leaf"}`}
      >
        <svg viewBox="0 0 24 24" className={`size-5 ${listening ? "working-dot" : ""}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
      <button
        type="button"
        disabled={listening}
        onClick={switchLanguage}
        aria-label={`Voice language: ${language === "en-IN" ? "English" : "Hindi"}. Tap to change.`}
        className="min-h-12 w-10 rounded-r-lg border border-l-0 border-line bg-card text-sm font-semibold hover:text-leaf"
      >
        {LANGUAGES[language]}
      </button>
    </div>
  );
}
