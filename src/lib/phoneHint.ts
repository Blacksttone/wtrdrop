import { registerPlugin } from "@capacitor/core";
import * as React from "react";
import { isNativeApp } from "@/lib/native";
import { tr } from "@/i18n";

interface WdPhoneHintPlugin { pick(): Promise<{ phone: string }> }
const WdPhoneHint = registerPlugin<WdPhoneHintPlugin>("WdPhoneHint");

/** "+919876543210" → "98765 43210" (Indian numbers); other numbers stay as they are. */
export function tidyPhone(raw: string): string {
  const d = raw.replace(/[^\d+]/g, "");
  const m = /^(?:\+?91)?([6-9]\d{9})$/.exec(d);
  return m ? `${m[1].slice(0, 5)} ${m[1].slice(5)}` : d;
}

/** Android only: shows the phone's own number(s) to tap. Returns null if cancelled or not available. */
export async function pickPhoneNumber(): Promise<string | null> {
  if (!isNativeApp) return null;
  try { return tidyPhone((await WdPhoneHint.pick()).phone); } catch { return null; }
}

/** Opens the number picker by itself once, when the phone field is still empty (Android app only). */
export function useAutoPhoneHint(phone: string, setPhone: (p: string) => void) {
  const latest = React.useRef({ phone, setPhone });
  latest.current = { phone, setPhone };
  React.useEffect(() => {
    if (!isNativeApp) return;
    const t = setTimeout(() => {
      if (latest.current.phone.trim()) return;
      void pickPhoneNumber().then((p) => { if (p && !latest.current.phone.trim()) latest.current.setPhone(p); });
    }, 700);
    return () => clearTimeout(t);
  }, []);
}

/** Small "Use this phone's number" link under a phone field (Android app only). */
export function PhoneHintButton({ onPick }: { onPick: (p: string) => void }) {
  if (!isNativeApp) return null;
  return React.createElement("button", {
    type: "button", className: "mt-1 text-xs font-semibold text-primary underline underline-offset-2",
    onClick: () => { void pickPhoneNumber().then((p) => { if (p) onPick(p); }); },
  }, tr("Use this phone's number"));
}
