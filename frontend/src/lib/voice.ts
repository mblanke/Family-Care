// Browser speech in/out for "Talk to the board". On-device only (no audio leaves the
// device): SpeechRecognition for listening, speechSynthesis for talking back. Both are
// feature-detected so unsupported browsers (notably some iOS PWA contexts) fall back to
// the typed mic box in TalkToBoard instead of breaking.

// webkitSpeechRecognition isn't in the standard TS DOM lib; declare the slice we use.
interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
}
type SRCtor = new () => SpeechRecognitionLike;

function getCtor(): SRCtor | null {
  const w = window as unknown as { SpeechRecognition?: SRCtor; webkitSpeechRecognition?: SRCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export function speechRecognitionSupported(): boolean {
  return getCtor() !== null;
}

export function speechSynthesisSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window;
}

export function speak(text: string): void {
  if (!speechSynthesisSupported() || !text) return;
  const u = new SpeechSynthesisUtterance(text);
  u.rate = 0.95; // a touch slower — clearer for older ears
  window.speechSynthesis.cancel(); // never let utterances pile up
  window.speechSynthesis.speak(u);
}

/** Listen for a single utterance. Resolves with the best transcript, rejects on error. */
export function listenOnce(lang = "en-US"): Promise<string> {
  return new Promise((resolve, reject) => {
    const Ctor = getCtor();
    if (!Ctor) return reject(new Error("Speech recognition not supported"));
    const rec = new Ctor();
    rec.lang = lang;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (e) => resolve(e.results[0][0].transcript.trim());
    rec.onerror = (e) => reject(new Error(e.error || "speech error"));
    rec.onend = () => {
      /* resolve happens in onresult; if nothing was heard, surface it */
    };
    try {
      rec.start();
    } catch (err) {
      reject(err as Error);
    }
  });
}
