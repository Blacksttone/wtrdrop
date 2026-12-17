import { BellRing, Layers } from "lucide-react";
import * as React from "react";
import { App } from "@capacitor/app";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { isNativeApp } from "@/lib/native";
import { openPopupSettings, popupStatus, type PopupStatus } from "@/lib/popup";
import { tr } from "@/i18n";
import { useOverlaysFree } from "@/lib/overlayBus";

const LATER_KEY = "wd-popup-ask-later";
const ASK_AGAIN_MS = 3 * 24 * 3600 * 1000;

/** The first-run permissions screen asks for the same things: never ask twice before it is done. */
function permsScreenPending() {
  try { return localStorage.getItem("wd-perms-done") !== "1"; } catch { return false; }
}

function askedRecently() {
  try { return Date.now() - Number(localStorage.getItem(LATER_KEY) || 0) < ASK_AGAIN_MS; } catch { return false; }
}

/**
 * Asks the customer, inside the app, to allow notifications, so the delivery
 * confirmation alert (with its Confirm / Later buttons) can reach them.
 * Re-checks when they come back from Settings; asks again after 3 days if they tap Later.
 */
export function PopupPermissionAsk() {
  const [st, setSt] = React.useState<PopupStatus | null>(null);
  const [open, setOpen] = React.useState(false);
  const free = useOverlaysFree();

  const check = React.useCallback(async () => {
    const s = await popupStatus();
    setSt(s);
    if (s && s.notifications && s.overlay) setOpen(false);
    return s;
  }, []);

  React.useEffect(() => {
    if (!isNativeApp) return;
    check().then((s) => { if (s && !(s.notifications && s.overlay) && !askedRecently() && !permsScreenPending()) setOpen(true); });
    const h = App.addListener("appStateChange", ({ isActive }) => { if (isActive) check(); });
    return () => { h.then((x) => x.remove()).catch(() => {}); };
  }, [check]);

  if (!open || !st || !free) return null;
  const later = () => { try { localStorage.setItem(LATER_KEY, String(Date.now())); } catch { /* ignore */ } setOpen(false); };
  const Row = ({ ok, icon, title, hint, which }: { ok: boolean; icon: React.ReactNode; title: string; hint: string; which: "notifications" | "fullScreen" | "overlay" }) => (
    <div className="flex items-center gap-3 rounded-xl border p-3">
      <div className="text-primary">{icon}</div>
      <div className="flex-1"><p className="font-semibold">{title}</p><p className="text-xs text-muted-foreground">{hint}</p></div>
      {ok ? <span className="text-sm font-semibold text-emerald-700">{tr("Allowed")}</span>
        : <Button size="sm" onClick={() => openPopupSettings(which)}>{tr("Allow")}</Button>}
    </div>
  );
  return (
    <Dialog open onOpenChange={(o) => !o && later()}>
      <DialogContent title={tr("Allow delivery alerts")} description={tr("When your water is delivered, a small pop-up asks you to confirm the cans, over any app you are using. Tap Confirm right there. Later reminds you in 2 hours.")}>
        <div className="space-y-2 text-sm" data-testid="popup-permission">
          <Row ok={st.notifications} which="notifications" icon={<BellRing className="h-6 w-6" />} title={tr("Notifications")} hint={tr("So the alert can reach you")} />
          <Row ok={st.overlay} which="overlay" icon={<Layers className="h-6 w-6" />} title={tr("Show pop-up over other apps")} hint={tr("Turn on \"Allow display over other apps\"")} />
          <Button variant="outline" className="w-full" onClick={later}>{tr("Later")}</Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
