import { App } from "@capacitor/app";
import * as React from "react";
import { isNativeApp } from "@/lib/native";
import { rpc } from "@/lib/supabase";

/**
 * Offline mode for delivery staff: a delivery (with cash) recorded without network is kept on the
 * phone and sent later. Each one has its own reference, so sending it twice saves it once.
 */
export type OfflineDelivery = {
  ref: string; customerId: string; customerName: string; orderId: string | null;
  expected: number; full: number; empty: number; cash: number; date: string; savedAt: string;
  error?: string;
};

const KEY = "wd-offline-queue";
export const CACHE_KEY = "wd-cache";
const subs = new Set<() => void>();
let syncing = false;

function read(): OfflineDelivery[] {
  try { return JSON.parse(localStorage.getItem(KEY) || "[]") as OfflineDelivery[]; } catch { return []; }
}
function write(list: OfflineDelivery[]) {
  try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage full / blocked */ }
  subs.forEach((f) => f());
}
const ref = () => (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`).replace(/-/g, "").slice(0, 32);

/** True when the request failed because there was no network (not because the server said no). */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== "undefined" && navigator.onLine === false) return true;
  const m = String((e as { message?: string })?.message ?? e ?? "").toLowerCase();
  return m.includes("failed to fetch") || m.includes("network") || m.includes("load failed") || m.includes("timeout") || m.includes("fetch");
}

export function queueDelivery(d: Omit<OfflineDelivery, "ref" | "savedAt">): OfflineDelivery {
  const item = { ...d, ref: ref(), savedAt: new Date().toISOString() };
  write([...read(), item]);
  return item;
}
export const offlineQueue = () => read();
export function discardOffline(r: string) { write(read().filter((x) => x.ref !== r)); }

/** Sends everything waiting. Returns how many were saved. */
export async function syncOffline(): Promise<number> {
  if (syncing || !read().length || (typeof navigator !== "undefined" && navigator.onLine === false)) return 0;
  syncing = true;
  let done = 0;
  try {
    for (const item of read()) {
      try {
        await rpc("sync_offline_delivery", {
          p_ref: item.ref, p_customer_id: item.customerId, p_order_id: item.orderId, p_expected: item.expected,
          p_full: item.full, p_empty: item.empty, p_date: item.date, p_cash: item.cash || 0, p_notes: null,
        });
        write(read().filter((x) => x.ref !== item.ref));
        done++;
      } catch (e) {
        if (isNetworkError(e)) break;  // still offline: try again later
        write(read().map((x) => (x.ref === item.ref ? { ...x, error: (e as Error).message } : x)));
      }
    }
  } finally {
    syncing = false;
    subs.forEach((f) => f());
  }
  return done;
}

function useOnline() {
  return React.useSyncExternalStore(
    (cb) => { window.addEventListener("online", cb); window.addEventListener("offline", cb); return () => { window.removeEventListener("online", cb); window.removeEventListener("offline", cb); }; },
    () => navigator.onLine, () => true,
  );
}

/** Queue + online state for the banner; also syncs when the network comes back, on app resume and every minute. */
export function useOfflineQueue(onSynced?: (n: number) => void) {
  const list = React.useSyncExternalStore((cb) => { subs.add(cb); return () => { subs.delete(cb); }; }, () => localStorage.getItem(KEY) ?? "[]", () => "[]");
  const online = useOnline();
  const items = React.useMemo(() => { try { return JSON.parse(list) as OfflineDelivery[]; } catch { return []; } }, [list]);
  const cb = React.useRef(onSynced); cb.current = onSynced;
  React.useEffect(() => {
    const run = () => syncOffline().then((n) => { if (n) cb.current?.(n); });
    run();
    window.addEventListener("online", run);
    const t = window.setInterval(run, 60_000);
    const h = isNativeApp ? App.addListener("appStateChange", ({ isActive }) => { if (isActive) run(); }) : null;
    return () => { window.removeEventListener("online", run); window.clearInterval(t); h?.then((x) => x.remove()).catch(() => {}); };
  }, []);
  return { items, online, sync: () => syncOffline().then((n) => { if (n) cb.current?.(n); return n; }) };
}

/** Sign-out: nothing from this account stays on the phone. */
export function clearOfflineData() {
  try { localStorage.removeItem(KEY); localStorage.removeItem(CACHE_KEY); } catch { /* ignore */ }
}
