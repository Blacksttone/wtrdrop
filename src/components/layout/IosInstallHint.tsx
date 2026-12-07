import { Share, X } from "lucide-react";
import * as React from "react";
import { isNativeApp } from "@/lib/native";
import { tr } from "@/i18n";

const KEY = "wd-ios-install-hint";

function isIphoneSafariBrowser() {
  if (typeof navigator === "undefined" || isNativeApp) return false;
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone = (navigator as Navigator & { standalone?: boolean }).standalone === true
    || window.matchMedia?.("(display-mode: standalone)").matches;
  return ios && !standalone;
}

/** iPhone has no APK: show how to add Waterdrop to the home screen (opens full screen like an app). */
export function IosInstallHint() {
  const [show, setShow] = React.useState(false);
  React.useEffect(() => {
    let dismissed = false;
    try { dismissed = localStorage.getItem(KEY) === "1"; } catch { /* storage blocked */ }
    setShow(!dismissed && isIphoneSafariBrowser());
  }, []);
  if (!show) return null;
  const close = () => {
    setShow(false);
    try { localStorage.setItem(KEY, "1"); } catch { /* storage blocked */ }
  };
  return (
    <div role="note" data-testid="ios-install-hint"
      className="fixed inset-x-3 bottom-3 z-50 flex items-start gap-3 rounded-2xl bg-slate-900 p-4 text-sm text-white shadow-xl"
      style={{ marginBottom: "env(safe-area-inset-bottom)" }}>
      <img src="/apple-touch-icon.png" alt="" className="h-10 w-10 rounded-xl" />
      <div className="flex-1">
        <p className="font-semibold">{tr("Install Waterdrop on your iPhone")}</p>
        <p className="mt-0.5 text-slate-300">
          {tr("Tap")}{" "}<Share className="inline h-4 w-4 -translate-y-0.5" />{" "}{tr("Share at the bottom of Safari, then")}{" "}<b className="text-white">{tr("Add to Home Screen")}</b>.
        </p>
      </div>
      <button type="button" aria-label={tr("Close")} onClick={close} className="p-1 text-slate-400"><X className="h-4 w-4" /></button>
    </div>
  );
}
