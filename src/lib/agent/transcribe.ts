import { CommerceError } from "../errors";

/** Two models with separate free limits. */
const MODELS = ["whisper-large-v3-turbo", "whisper-large-v3"];
const FILE_TYPES: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a" };
const MAX_BYTES = 1_000_000; // far more than the 20 seconds that the chat records
const TIMEOUT_MS = 15_000;
/** Helps with words that a speech model rarely hears. */
const VOCABULARY = "Masala dosa, idli sambar, paneer tikka, chilli paneer, biryani, jeera rice, chole bhature, gulab jamun, teekha, do plate.";

export const SPOKEN_LANGUAGES = ["en", "hi"] as const;
export type SpokenLanguage = (typeof SPOKEN_LANGUAGES)[number];

/** Turns a short recording into text, for browsers without speech recognition of their own. The recording is not stored. */
export async function transcribe(recording: Blob, language: SpokenLanguage): Promise<string> {
  const extension = FILE_TYPES[recording.type.split(";")[0]];
  if (!extension) throw new CommerceError("INVALID_INPUT", "This browser's recording format isn't supported. You can type instead.");
  if (recording.size === 0 || recording.size > MAX_BYTES) throw new CommerceError("INVALID_INPUT", "That recording is empty or too long. Please try again.");
  if (!process.env.GROQ_API_KEY) throw unavailable();

  let limited = false;
  for (const model of MODELS) {
    const form = new FormData();
    form.set("file", recording, `order.${extension}`);
    form.set("model", model);
    form.set("language", language);
    form.set("prompt", VOCABULARY);
    form.set("temperature", "0");
    const response = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.GROQ_API_KEY}` },
      body: form,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    }).catch(() => undefined);
    if (response?.ok) return String(((await response.json()) as { text?: string }).text ?? "").trim();
    if (response?.status === 400) throw new CommerceError("INVALID_INPUT", "I couldn't make out that recording. Please try again.");
    limited ||= response?.status === 429;
    console.warn(`[genie] groq/${model} skipped:`, response?.status ?? "no answer");
  }
  throw limited ? new CommerceError("RATE_LIMITED", "Voice has reached its free limit for now. You can type instead.") : unavailable();
}

const unavailable = () => new CommerceError("INTERNAL", "Voice isn't available right now. You can type instead.");
