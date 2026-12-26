import { CommerceError } from "../errors";

/** Two models with separate free limits, the more accurate one first. */
const MODELS = ["whisper-large-v3", "whisper-large-v3-turbo"];
const FILE_TYPES: Record<string, string> = { "audio/webm": "webm", "audio/ogg": "ogg", "audio/mp4": "m4a" };
const MAX_BYTES = 1_000_000; // far more than the 20 seconds that the chat records
const TIMEOUT_MS = 15_000;
/**
 * Whisper copies the style and spelling of its prompt, so these sound like real
 * orders: Hinglish, with dishes from our menus. Groq allows 224 tokens at most,
 * and Hindi script uses them up quickly. On an unclear recording Whisper can
 * repeat the prompt, so it must never contain a yes to an order.
 */
const EXAMPLES: Record<SpokenLanguage, string> = {
  en:
    "Bhaiya, do plate masala dosa aur ek idli sambar chahiye. Kuch teekha dikhao, 300 rupees ke andar. Zyada mirchi mat daalna. " +
    "Pav bhaji, vada pav, pani puri, bhel puri, chole bhature, dal makhani, aloo paratha, kadai paneer, chilli paneer, jeera rice, rogan josh, biryani, gulab jamun, rasmalai.",
  hi: "भैया, दो प्लेट मसाला डोसा और एक पनीर बिरयानी चाहिए। तीखा कम, 300 रुपये के अंदर। छोले भटूरे, गुलाब जामुन।",
};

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
    form.set("prompt", EXAMPLES[language]);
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
