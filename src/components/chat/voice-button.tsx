"use client";

import { useEffect, useRef, useState } from "react";
import { ApiError } from "../api";
import { canRecord, recordOrder } from "./recorder";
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

/** Set once the browser's own speech recognition has failed, so the next order goes straight to a recording. */
const NO_RECOGNITION_KEY = "genie-voice-record";

const NOT_HEARD = "I didn't hear anything. Tap the microphone and try again.";
const BLOCKED = "The microphone is blocked. Allow it for this site in your browser's settings, then try again.";
const NO_MICROPHONE = "No microphone was found. Connect one, or type instead.";

/** Speech recognition errors that a recording would run into as well. The others mean the browser can't recognise speech. */
const PROBLEMS: Record<string, string> = {
  "not-allowed": BLOCKED,
  "no-speech": NOT_HEARD,
  "audio-capture": NO_MICROPHONE,
};
const RECORDING_PROBLEMS: Record<string, string> = {
  NotAllowedError: BLOCKED,
  NotFoundError: NO_MICROPHONE,
  NotReadableError: "Another app is using the microphone. Close it and try again.",
};

type Props = { onText: (text: string) => void; onDone: (text: string) => void };

/**
 * Voice ordering. It uses the browser's own speech recognition where that
 * works, because it is free and shows words as they are spoken. Brave and
 * Firefox don't offer it, so there we record the order and our server turns it
 * into text.
 */
export function VoiceButton({ onText, onDone }: Props) {
  const [language, setLanguage] = useState<Language>(() => readTab<Language>(LANGUAGE_KEY) ?? "en-IN");
  const [status, setStatus] = useState<"idle" | "listening" | "writing">("idle");
  const [note, setNote] = useState<string>();
  const stop = useRef<(() => void) | null>(null);
  const closed = useRef(false);
  useEffect(() => {
    closed.current = false;
    return () => {
      closed.current = true;
      stop.current?.();
    };
  }, []);

  const speech = window as unknown as SpeechWindow;
  const Recognizer = speech.SpeechRecognition ?? speech.webkitSpeechRecognition;
  if ((!Recognizer && !canRecord()) || process.env.NEXT_PUBLIC_VOICE === "off") return null;
  const listening = status === "listening";

  function finish(text: string, problem?: string) {
    stop.current = null;
    if (closed.current) return;
    setStatus("idle");
    setNote(problem);
    if (text.trim()) onDone(text.trim());
  }

  function start() {
    if (listening) {
      stop.current?.();
      return;
    }
    stopSpeaking(); // or the microphone would hear Genie
    setNote(undefined);
    setStatus("listening");
    // Brave has the speech API but not the service behind it.
    if (Recognizer && !("brave" in navigator) && !readTab(NO_RECOGNITION_KEY)) recognise(new Recognizer());
    else void record();
  }

  function recognise(recognition: Recognition) {
    let heard = "";
    let error: string | undefined;
    recognition.lang = language;
    recognition.interimResults = true;
    recognition.onresult = ({ results }) => {
      heard = Array.from(results, (result) => result[0].transcript).join(" ");
      onText(heard);
    };
    recognition.onerror = (event) => (error = event.error);
    recognition.onend = () => {
      if (heard.trim() || !error || error === "aborted") finish(heard);
      else if (PROBLEMS[error]) finish("", PROBLEMS[error]);
      else fallBack(error);
    };
    stop.current = () => recognition.stop();
    try {
      recognition.start();
    } catch {
      fallBack("start");
    }
  }

  function fallBack(error: string) {
    if (closed.current) return;
    if (!canRecord()) {
      finish("", `This browser can't recognise speech (${error}). Use Chrome, Edge or Safari, or type instead.`);
      return;
    }
    writeTab(NO_RECOGNITION_KEY, true);
    void record("Please say that again.");
  }

  async function record(request = "Listening.") {
    const recording = new AbortController();
    stop.current = () => recording.abort();
    setNote(`${request} Groq turns the recording into text, and we don't keep it.`);
    try {
      const text = await recordOrder(language === "hi-IN" ? "hi" : "en", recording.signal, () => {
        if (closed.current) return;
        setStatus("writing");
        setNote("Writing down your order…");
      });
      finish(text, text ? undefined : NOT_HEARD);
    } catch (error) {
      const { name, message } = error as Error;
      finish("", error instanceof ApiError ? message : (RECORDING_PROBLEMS[name] ?? `Recording failed (${name}). Try again, or type instead.`));
    }
  }

  function switchLanguage() {
    const next: Language = language === "en-IN" ? "hi-IN" : "en-IN";
    writeTab(LANGUAGE_KEY, next);
    setLanguage(next);
  }

  return (
    <div className="relative flex shrink-0">
      {note && (
        <p role="status" className="absolute right-0 bottom-full mb-2 w-56 rounded-xl bg-ink px-3 py-2 text-sm text-paper">
          {note}
        </p>
      )}
      <button
        type="button"
        aria-pressed={listening}
        aria-label={listening ? "Stop listening" : "Order by voice"}
        disabled={status === "writing"}
        onClick={start}
        className={`grid min-h-12 w-12 place-items-center rounded-xl ${listening ? "bg-chilli text-white" : "text-brand hover:bg-brand-soft"}`}
      >
        <svg viewBox="0 0 24 24" className={`size-5 ${status === "idle" ? "" : "working-dot"}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden>
          <rect x="9" y="3" width="6" height="11" rx="3" />
          <path d="M5 11a7 7 0 0 0 14 0M12 18v3" />
        </svg>
      </button>
      <button
        type="button"
        disabled={status !== "idle"}
        onClick={switchLanguage}
        aria-label={`Voice language: ${language === "en-IN" ? "English" : "Hindi"}. Tap to change.`}
        className="min-h-12 w-10 rounded-xl text-sm font-semibold hover:bg-brand-soft"
      >
        {LANGUAGES[language]}
      </button>
    </div>
  );
}
