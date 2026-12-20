import * as React from "react";
import { ta } from "./ta";
import { setDomDictionary } from "./domTranslate";

export type Lang = "en" | "ta" | "hi" | "te" | "ml";
export const LANGS: Lang[] = ["en", "ta", "hi", "te", "ml"];
type Dict = Record<string, string>;
// Tamil is built in; Hindi, Telugu and Malayalam load on demand (kept out of the first download).
const dicts: Partial<Record<Lang, Dict>> = { ta };
const loaders: Partial<Record<Lang, () => Promise<Dict>>> = {
  hi: () => import("./hi").then((m) => m.hi),
  te: () => import("./te").then((m) => m.te),
  ml: () => import("./ml").then((m) => m.ml),
};
/** Makes sure a language's words are loaded (call before switching to it). */
export async function ensureLang(l: Lang): Promise<void> {
  if (l === "en" || dicts[l]) return;
  try { dicts[l] = await loaders[l]!(); } catch { /* offline first time: falls back to English */ }
}
const KEY = "wd-lang";

let lang: Lang = (() => {
  try { const v = localStorage.getItem(KEY) as Lang | null; return v && LANGS.includes(v) ? v : "en"; } catch { return "en"; }
})();
const listeners = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = lang;

export const getLang = () => lang;
/** True once the person picked a language (first-open screen or Settings). */
export const langChosen = () => { try { return localStorage.getItem(KEY) != null; } catch { return true; } };

/** Switch the app language; screens re-render in the new language straight away. */
export async function setLang(l: Lang) {
  await ensureLang(l);
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
  document.documentElement.lang = l;
  window.dispatchEvent(new CustomEvent("wd-lang-native", { detail: l })); // native pop-up language
  listeners.forEach((f) => f());
  setDomDictionary(l === "en" ? null : dicts[l] ?? null);
}

export function useLang(): Lang {
  return React.useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, getLang, getLang);
}

/**
 * Translate an English UI text. The English text is the key; missing Tamil falls back to English.
 * `{name}` placeholders are filled from `vars`: tr("Only {n} cans left", { n: 2 }).
 */
export function tr(s: string, vars?: Record<string, string | number | null | undefined>): string {
  let out = lang === "en" ? s : (dicts[lang]?.[s] ?? s);
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? "") : m));
  return out;
}

/** "can" / "cans" in English; Tamil has one word. */
const CAN: Partial<Record<Lang, string>> = { ta: "கேன்", hi: "कैन", te: "క్యాన్", ml: "കാൻ" };
export const cansWord = (n: number) => CAN[lang] ?? (n === 1 ? "can" : "cans");

/** English plural "s" (Tamil has none): `can{pl(n)}`. */
export const pl = (n: number) => (lang !== "en" || n === 1 ? "" : "s");

/** Start translating the screen's fixed English text (called once when the app starts). */
export async function startScreenTranslation() {
  await ensureLang(lang);
  if (lang !== "en") setDomDictionary(dicts[lang] ?? null);
}

/** Speech / number locale for the current language. */
export const speechLocale = () => ({ en: "en-IN", ta: "ta-IN", hi: "hi-IN", te: "te-IN", ml: "ml-IN" })[lang];
