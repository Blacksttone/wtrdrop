import { App } from "@capacitor/app";
import { Geolocation } from "@capacitor/geolocation";
import { PushNotifications } from "@capacitor/push-notifications";
import { BellRing, Check, Layers, MapPin } from "lucide-react";
import * as React from "react";
import { useAuth } from "@/auth/AuthProvider";
import { LOOK_ART } from "@/components/brand/AuthMascots";
import { Button } from "@/components/ui/button";
import { useLook } from "@/lib/look";
import { isNativeApp } from "@/lib/native";
import { openPopupSettings, popupStatus } from "@/lib/popup";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import { OverlayGuide } from "./OverlayGuide";
import { setOverlay, whenOff } from "@/lib/overlayBus";

const DONE_KEY = "wd-perms-done";
type Key = "notifications" | "overlay" | "location";
type State = Record<Key, boolean>;

/** Testers can preview the screen in a browser with localStorage "wd-perms-preview" = "1". */
const preview = () => { try { return localStorage.getItem("wd-perms-preview") === "1"; } catch { return false; } };
const seen = () => { try { return localStorage.getItem(DONE_KEY) === "1"; } catch { return true; } };

async function readState(): Promise<State> {
  const p = await popupStatus();
  let location = false;
  try { location = (await Geolocation.checkPermissions()).location === "granted"; } catch { /* web */ }
  return { notifications: !!p?.notifications, overlay: !!p?.overlay, location };
}

/** Notifications for everyone; customers also need the pop-up over other apps (delivery confirmation). */
const missingRequired = (st: State, isSupplier: boolean) => !st.notifications || (!isSupplier && !st.overlay);
/** Back after this long in the background counts as opening the app again: ask again. */
const REOPEN_MS = 30 * 60 * 1000;

/**
 * Asks for the permissions Waterdrop needs, one tap each: notifications (all), pop-up over other
 * apps (customers: delivery confirmation), location (address / delivery route).
 * First open after sign-in: always. After that: every time the app is opened while a required one
 * is still off ("Skip for now" hides it until the next open). Re-checks when coming back from Settings.
 */
export function PermissionsGate() {
  const { session, supplier, profile } = useAuth();
  const look = useLook();
  const [skipped, setSkipped] = React.useState(false);
  const [guide, setGuide] = React.useState(false);
  const [st, setSt] = React.useState<State | null>(null);
  const isSupplier = !!supplier;
  const signedIn = (isNativeApp || preview()) && !!session && !!profile;

  const refresh = React.useCallback(async () => setSt(await readState()), []);
  React.useEffect(() => {
    if (!signedIn) return;
    refresh();
    let hiddenAt = 0;
    const h = App.addListener("appStateChange", ({ isActive }) => {
      if (!isActive) { hiddenAt = Date.now(); return; }
      if (hiddenAt && Date.now() - hiddenAt >= REOPEN_MS) setSkipped(false);
      refresh();
    });
    return () => { h.then((x) => x.remove()).catch(() => {}); };
  }, [signedIn, refresh]);

  const needed = signedIn && !skipped && !!st && (!seen() || missingRequired(st, isSupplier));
  // Let the update dialog and the page guide go first: wait a moment (guides start ~0.7 s after
  // a page opens), then until neither is on screen, and claim the screen at once so a guide that
  // is just about to start waits for us instead.
  const [ready, setReady] = React.useState(false);
  React.useEffect(() => {
    if (!needed) { setReady(false); return; }
    let cancelWait = () => {};
    const t = window.setTimeout(() => { cancelWait = whenOff(["tour", "update"], () => { setOverlay("gate", true); setReady(true); }); }, 1600);
    return () => { window.clearTimeout(t); cancelWait(); };
  }, [needed]);
  const active = needed && ready;
  React.useEffect(() => { setOverlay("gate", active); return () => setOverlay("gate", false); }, [active]);

  if (!active || !st) return null;

  const rows: { key: Key; icon: React.ReactNode; title: string; why: string; required: boolean; ask: () => Promise<unknown> }[] = [
    {
      key: "notifications", icon: <BellRing className="h-6 w-6" />, required: true,
      title: tr("Notifications"),
      why: isSupplier ? tr("New orders and payments reach you at once.") : tr("Delivery confirmations, low water and bills reach you at once."),
      ask: async () => {
        const r = await PushNotifications.requestPermissions().catch(() => null);
        if (r?.receive !== "granted") await openPopupSettings("notifications");
      },
    },
    ...(isSupplier ? [] : [{
      key: "overlay" as Key, icon: <Layers className="h-6 w-6" />, required: true,
      title: tr("Show pop-up over other apps"),
      why: tr("Confirm deliveries from a small pop-up, without opening the app."),
      ask: async () => setGuide(true),
    }]),
    {
      key: "location", icon: <MapPin className="h-6 w-6" />, required: false,
      title: tr("Location"),
      why: isSupplier ? tr("Route plan and directions to customers.") : tr("So the delivery person finds your place easily."),
      ask: () => Geolocation.requestPermissions({ permissions: ["location"] }).catch(() => null),
    },
  ];
  const allRequired = rows.filter((r) => r.required).every((r) => st[r.key]);
  const finish = () => { try { localStorage.setItem(DONE_KEY, "1"); localStorage.setItem("wd-popup-ask-later", String(Date.now())); } catch { /* ignore */ } setSkipped(true); };

  return (
    <div className="fixed inset-0 z-[60] flex flex-col overflow-y-auto bg-gradient-to-b from-[var(--hero-from)] via-[var(--hero-via)] to-[var(--hero-to)] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-white"
      role="dialog" aria-modal="true" aria-label={tr("Allow permissions")} data-testid="permissions-gate">
      <div className="mx-auto mt-2 w-full max-w-md">
        <img src={LOOK_ART[look].src} alt="" className="mx-auto w-44 select-none" draggable={false}
          style={{ animation: "wd-i-pop .6s cubic-bezier(0.22,1,0.36,1) both, wd-i-breathe 3.6s ease-in-out .6s infinite", transformOrigin: "50% 100%" }} />
        <div className="-mt-2 rounded-[1.75rem] bg-white p-5 text-slate-900 shadow-xl">
          <h1 className="text-center text-2xl font-extrabold text-primary">{tr("Allow permissions")}</h1>
          <p className="mt-1 text-center text-sm text-slate-500">{tr("Waterdrop needs these to work well. Tap Allow on each.")}</p>
          <div className="mt-4 space-y-3">
            {rows.map((r, i) => {
              const ok = st[r.key];
              return (
                <div key={r.key} data-testid={`perm-${r.key}`}
                  className={cn("flex items-center gap-3 rounded-2xl border p-3", ok ? "border-emerald-200 bg-emerald-50" : "border-slate-200")}
                  style={{ animation: `wd-i-pop .5s cubic-bezier(0.22,1,0.36,1) ${0.2 + i * 0.12}s both` }}>
                  <span className={cn("flex h-11 w-11 shrink-0 items-center justify-center rounded-xl", ok ? "bg-emerald-500 text-white" : "bg-primary/10 text-primary")}>{r.icon}</span>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold">{r.title}{r.required && !ok && <span className="ml-1.5 rounded bg-rose-100 px-1.5 py-0.5 text-[10px] font-bold uppercase text-rose-700">{tr("Required")}</span>}</p>
                    <p className="text-xs text-slate-500">{r.why}</p>
                  </div>
                  {ok ? <span className="flex items-center gap-1 text-sm font-semibold text-emerald-700"><Check className="h-4 w-4" />{tr("Allowed")}</span>
                    : <Button size="sm" onClick={async () => { await r.ask(); setTimeout(refresh, 400); }}>{tr("Allow")}</Button>}
                </div>
              );
            })}
          </div>
          <Button className="mt-5 w-full" size="lg" onClick={finish} disabled={!allRequired} data-testid="perm-continue">
            {allRequired ? tr("Continue") : tr("Allow the required ones to continue")}
          </Button>
          {!allRequired && <button type="button" className="mt-2 w-full py-1 text-xs text-slate-400 underline" onClick={finish}>{tr("Skip for now")}</button>}
        </div>
      </div>
      {guide && (
        <OverlayGuide onClose={() => setGuide(false)}
          onOpen={() => { setGuide(false); openPopupSettings("overlay", tr("Find Waterdrop in the list → tap it → turn the switch ON → press back")); }} />
      )}
    </div>
  );
}
