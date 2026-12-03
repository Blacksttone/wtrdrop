import { MapPinned } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Card, CardContent } from "@/components/ui/card";
import { Switch } from "@/components/ui/input";
import { getCurrentLocation } from "./location";
import { rpc } from "./supabase";
import { errorMessage } from "./errors";
import { tr } from "@/i18n";

const KEY = "wd-on-duty";
const EVENT = "wd-duty-change";
const EVERY_MS = 2 * 60 * 1000;

const read = () => { try { return localStorage.getItem(KEY) === "1"; } catch { return false; } };
const subscribe = (cb: () => void) => { window.addEventListener(EVENT, cb); return () => window.removeEventListener(EVENT, cb); };

/** "On duty" switch for supplier team members (remembered on this phone). */
export function useOnDuty(): [boolean, (on: boolean) => void] {
  const on = React.useSyncExternalStore(subscribe, read, () => false);
  const set = React.useCallback((v: boolean) => {
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch { /* storage blocked */ }
    window.dispatchEvent(new Event(EVENT));
    if (!v) rpc("set_my_duty", { p_on_duty: false }).catch(() => {});
  }, []);
  return [on, set];
}

async function sendLocation() {
  const p = await getCurrentLocation();
  await rpc("update_my_location", { p_latitude: p.latitude, p_longitude: p.longitude,
    p_accuracy_m: p.accuracy == null ? null : Math.round(p.accuracy), p_on_duty: true });
  return p;
}

/** While on duty and the app is open, shares the phone's location every 2 minutes. Mounted once in the supplier app. */
export function DutyLocationSync() {
  const [on, setOn] = useOnDuty();
  React.useEffect(() => {
    if (!on) return;
    let stopped = false;
    const tick = () => {
      if (document.visibilityState !== "visible") return;
      sendLocation().catch((e) => {
        if (stopped) return;
        toast.error(`On duty: ${errorMessage(e)}`);
        setOn(false);
      });
    };
    tick();
    const t = setInterval(tick, EVERY_MS);
    document.addEventListener("visibilitychange", tick);
    return () => { stopped = true; clearInterval(t); document.removeEventListener("visibilitychange", tick); };
  }, [on, setOn]);
  return null;
}

/** Card with the on-duty switch. */
export function DutyToggle() {
  const [on, setOn] = useOnDuty();
  return (
    <Card className={on ? "border-emerald-300 bg-emerald-50/60" : undefined}>
      <CardContent className="flex items-center gap-3 p-4">
        <MapPinned className={on ? "h-6 w-6 text-stock-ok" : "h-6 w-6 text-muted-foreground"} />
        <div className="flex-1 text-sm">
          <p className="font-semibold">{on ? tr("On duty") : tr("Off duty")}</p>
          <p className="text-muted-foreground">
            {on ? tr("New orders near you come to you. Your location is shared every 2 minutes while the app is open.")
                : tr("Turn on to get orders near you. Your location is shared only while you are on duty.")}
          </p>
        </div>
        <Switch id="duty" label={tr("On duty")} checked={on} onChange={setOn} />
      </CardContent>
    </Card>
  );
}
