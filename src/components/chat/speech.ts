/** Reads a reply aloud with the browser's own voices, which are free and need no key. */
export function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  stopSpeaking();
  const words = text.replace(/[*_`#]/g, "").trim();
  if (!words) return;
  const speech = new SpeechSynthesisUtterance(words);
  speech.lang = /[\u0900-\u097F]/.test(words) ? "hi-IN" : "en-IN";
  window.speechSynthesis.speak(speech);
}

export function stopSpeaking() {
  if ("speechSynthesis" in window) window.speechSynthesis.cancel();
}
