import { registerPlugin } from "@capacitor/core";
import { isNativeApp } from "./native";

export interface PopupStatus { notifications: boolean; fullScreen: boolean; overlay: boolean }
interface WdPopupPlugin {
  status(): Promise<PopupStatus>;
  openSettings(o: { which: "fullScreen" | "overlay" | "notifications"; hint?: string }): Promise<void>;
  setPrefs(o: { look?: string; lang?: string }): Promise<void>;
}
const WdPopup = registerPlugin<WdPopupPlugin>("WdPopup");

/** What the delivery confirmation pop-up is allowed to do on this phone (null on the website / old app). */
export async function popupStatus(): Promise<PopupStatus | null> {
  if (!isNativeApp) return null;
  try { return await WdPopup.status(); } catch { return null; }
}

/** `hint` is shown as a short message over the Settings screen (for phones that open a list of all apps). */
export async function openPopupSettings(which: "fullScreen" | "overlay" | "notifications", hint?: string) {
  await WdPopup.openSettings({ which, hint }).catch(() => {});
}

/** In-app link from a pop-up URL: com.waterdrop.app://popup?link=/app/deliveries%3Fconfirm%3D1 */
export function linkFromPopupUrl(url: string | undefined | null): string | null {
  if (!url || !url.startsWith("com.waterdrop.app://popup")) return null;
  try {
    const link = new URL(url.replace("com.waterdrop.app://", "https://x/")).searchParams.get("link");
    return link && link.startsWith("/") && !link.startsWith("//") ? link : null;
  } catch { return null; }
}

/** Tell the native delivery pop-up the app's look and language. */
export function syncPopupPrefs(o: { look?: string; lang?: string }) {
  if (!isNativeApp) return;
  WdPopup.setPrefs(o).catch(() => {});
}
