import * as React from "react";
import { useCustomerDeliveries } from "@/lib/queries";
import { setOverlay, useOverlaysFree } from "@/lib/overlayBus";
import { ConfirmDialog } from "@/pages/customer/Deliveries";

const LATER_MS = 2 * 60 * 60 * 1000;
const KEY = "wd-confirm-later";
const laterUntil = (id: string) => { try { return Number(JSON.parse(localStorage.getItem(KEY) ?? "{}")[id] ?? 0); } catch { return 0; } };
const setLater = (ids: string[]) => {
  try {
    const m = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    for (const id of ids) m[id] = Date.now() + LATER_MS;
    localStorage.setItem(KEY, JSON.stringify(m));
  } catch { /* storage blocked */ }
};

/**
 * Opening the app with a delivery still waiting for confirmation: ask straight away.
 * Unconfirmed cans are not added to the stock or the bill. "Later" puts all of them off for 2 hours.
 */
export function PendingConfirmPrompt({ customerId }: { customerId: string }) {
  const { data } = useCustomerDeliveries(customerId);
  const free = useOverlaysFree(1500, "confirm");
  const [, force] = React.useReducer((n: number) => n + 1, 0);
  const [skipped, setSkipped] = React.useState<Set<string>>(new Set());
  const pending = (data ?? []).filter((d) => d.status === "awaiting_confirmation" && !skipped.has(d.id) && laterUntil(d.id) < Date.now());
  const d = pending[pending.length - 1]; // oldest first
  // Re-check when the app comes back to the front (the 2-hour "Later" may have passed).
  React.useEffect(() => {
    const on = () => { if (document.visibilityState === "visible") force(); };
    document.addEventListener("visibilitychange", on);
    return () => document.removeEventListener("visibilitychange", on);
  }, []);
  // Other small pop-ups (bill ready, …) wait until the cans are confirmed or put off.
  const waiting = Boolean(d);
  React.useEffect(() => { setOverlay("confirm", waiting); return () => setOverlay("confirm", false); }, [waiting]);
  if (!d || !free) return null;
  return <ConfirmDialog key={d.id} delivery={d} later onClose={() => { const ids = pending.map((x) => x.id); setLater(ids); setSkipped((s) => new Set([...s, ...ids])); }} />;
}
