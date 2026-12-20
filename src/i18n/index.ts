import * as React from "react";
import { ta } from "./ta";
import { setDomDictionary } from "./domTranslate";

export type Lang = "en" | "ta";
const KEY = "wd-lang";

let lang: Lang = (() => {
  try { return localStorage.getItem(KEY) === "ta" ? "ta" : "en"; } catch { return "en"; }
})();
const listeners = new Set<() => void>();
if (typeof document !== "undefined") document.documentElement.lang = lang;

export const getLang = () => lang;
/** True once the person picked a language (first-open screen or Settings). */
export const langChosen = () => { try { return localStorage.getItem(KEY) != null; } catch { return true; } };

/** Switch the app language; screens re-render in the new language straight away. */
export function setLang(l: Lang) {
  lang = l;
  try { localStorage.setItem(KEY, l); } catch { /* private mode */ }
  document.documentElement.lang = l;
  window.dispatchEvent(new CustomEvent("wd-lang-native", { detail: l })); // native pop-up language
  listeners.forEach((f) => f());
  setDomDictionary(l === "en" ? null : ta);
}

export function useLang(): Lang {
  return React.useSyncExternalStore((cb) => { listeners.add(cb); return () => { listeners.delete(cb); }; }, getLang, getLang);
}

/**
 * Translate an English UI text. The English text is the key; missing Tamil falls back to English.
 * `{name}` placeholders are filled from `vars`: tr("Only {n} cans left", { n: 2 }).
 */
export function tr(s: string, vars?: Record<string, string | number | null | undefined>): string {
  let out = lang === "ta" ? (ta[s] ?? s) : s;
  if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k] ?? "") : m));
  return out;
}

/** "can" / "cans" in English; Tamil has one word. */
export const cansWord = (n: number) => (lang === "ta" ? "கேன்" : n === 1 ? "can" : "cans");

/** English plural "s" (Tamil has none): `can{pl(n)}`. */
export const pl = (n: number) => (lang === "ta" || n === 1 ? "" : "s");

/** Start translating the screen's fixed English text (called once when the app starts). */
export function startScreenTranslation() {
  if (lang !== "en") setDomDictionary(ta);
}
