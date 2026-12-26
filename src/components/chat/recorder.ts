import { api } from "../api";

const LONGEST_MS = 20_000;
const PAUSE_MS = 1_500; // this much quiet after speech ends the recording
const SPEECH_LEVEL = 0.01;
const CHECK_EVERY_MS = 100;

export const canRecord = () => typeof MediaRecorder !== "undefined" && Boolean(navigator.mediaDevices?.getUserMedia);

/** Records until the customer pauses, or `stop` fires. Resolves to null when nobody spoke. */
async function record(stop: AbortSignal): Promise<Blob | null> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const context = new AudioContext();
  let timer: ReturnType<typeof setInterval> | undefined;
  try {
    const analyser = context.createAnalyser();
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    const recorder = new MediaRecorder(stream);
    const parts: Blob[] = [];
    let measured = false;
    let lastSpoke = 0;

    await new Promise<void>((resolve, reject) => {
      const finish = () => (recorder.state === "inactive" ? resolve() : recorder.stop());
      recorder.ondataavailable = ({ data }) => parts.push(data);
      recorder.onstop = () => resolve();
      recorder.onerror = () => reject(new Error("The recording stopped"));
      recorder.start();
      const started = Date.now();
      timer = setInterval(() => {
        const now = Date.now();
        if (context.state === "running") {
          measured = true;
          analyser.getFloatTimeDomainData(samples);
          const level = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length);
          if (level > SPEECH_LEVEL) lastSpoke = now;
        }
        if ((lastSpoke && now - lastSpoke > PAUSE_MS) || now - started > LONGEST_MS) finish();
      }, CHECK_EVERY_MS);
      if (stop.aborted) finish();
      else stop.addEventListener("abort", finish, { once: true });
    });
    // Speech models invent words for silence, so a silent recording is never sent.
    return measured && !lastSpoke ? null : new Blob(parts, { type: recorder.mimeType });
  } finally {
    clearInterval(timer);
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  }
}

/** Records an order and has our server turn it into text. Resolves to "" when nobody spoke. */
export async function recordOrder(language: "en" | "hi", stop: AbortSignal, onRecorded: () => void): Promise<string> {
  const recording = await record(stop);
  onRecorded();
  if (!recording) return "";
  const form = new FormData();
  form.set("audio", recording);
  form.set("language", language);
  return (await api<{ text: string }>("/api/transcribe", "POST", form)).text;
}
