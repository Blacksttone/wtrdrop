import * as React from "react";
import { syncPopupPrefs } from "./popup";

/** App look chosen on first open: "boy" = blue theme + boy character, "girl" = pink theme + girl character. */
export type Look = "boy" | "girl";
const KEY = "wd-look";
const EVENT = "wd-look-change";

export function savedLook(): Look | null {
  try { const v = localStorage.getItem(KEY); return v === "boy" || v === "girl" ? v : null; } catch { return null; }
}
export const currentLook = (): Look => savedLook() ?? "boy";

/** Applies the theme to <html> (CSS switches colours on data-look) and the phone's status-bar colour. */
export function applyLook(l: Look = currentLook()) {
  document.documentElement.dataset.look = l;
  syncPopupPrefs({ look: l });
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", l === "girl" ? "#db2777" : "#0b6bcb");
}

export function setLook(l: Look) {
  try { localStorage.setItem(KEY, l); } catch { /* ignore */ }
  applyLook(l);
  window.dispatchEvent(new Event(EVENT));
}

export function useLook(): Look {
  return React.useSyncExternalStore(
    (cb) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); },
    currentLook,
    () => "boy",
  );
}
