import { SpeechRecognition } from "@capacitor-community/speech-recognition";
import { isNativeApp } from "@/lib/native";

type WebRec = {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((e: { results: { 0: { transcript: string } }[] }) => void) | null;
  onerror: ((e: { error: string }) => void) | null; onend: (() => void) | null; start: () => void; stop: () => void;
};
const WebSpeech = (): (new () => WebRec) | null => {
  const w = window as unknown as { SpeechRecognition?: new () => WebRec; webkitSpeechRecognition?: new () => WebRec };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** Can this phone / browser listen? (Android app: Google speech; browser: Web Speech API.) */
export async function voiceAvailable(): Promise<boolean> {
  if (isNativeApp) {
    try { return (await SpeechRecognition.available()).available; } catch { return false; }
  }
  return WebSpeech() != null;
}

/** Listens once and returns what was said (null when nothing / not allowed). `lang` like "en-IN" or "ta-IN". */
export async function listenOnce(lang: string): Promise<string | null> {
  if (isNativeApp) {
    const perm = await SpeechRecognition.requestPermissions().catch(() => null);
    if (perm?.speechRecognition !== "granted") throw new Error("Allow the microphone to search by voice.");
    const r = await SpeechRecognition.start({ language: lang, maxResults: 1, popup: true, partialResults: false });
    return r.matches?.[0]?.trim() || null;
  }
  const Rec = WebSpeech();
  if (!Rec) return null;
  return new Promise((resolve, reject) => {
    const rec = new Rec();
    let said: string | null = null;
    rec.lang = lang; rec.interimResults = false; rec.maxAlternatives = 1;
    rec.onresult = (e) => { said = e.results[0]?.[0]?.transcript?.trim() || null; };
    rec.onerror = (e) => (e.error === "no-speech" ? resolve(null) : reject(new Error(e.error === "not-allowed" ? "Allow the microphone to search by voice." : e.error)));
    rec.onend = () => resolve(said);
    rec.start();
  });
}
