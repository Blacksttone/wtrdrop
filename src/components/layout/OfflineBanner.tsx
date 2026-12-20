import { useQueryClient } from "@tanstack/react-query";
import { CloudOff, RefreshCw, Trash2, WifiOff } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { discardOffline, useOfflineQueue } from "@/lib/offline";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

/** Supplier screens: "You're offline" and "N deliveries waiting to send", with Send now. */
export function OfflineBanner() {
  const qc = useQueryClient();
  const [busy, setBusy] = React.useState(false);
  const { items, online, sync } = useOfflineQueue((n) => {
    toast.success(tr("{n} offline deliveries sent", { n }));
    qc.invalidateQueries();
  });
  const failed = items.filter((i) => i.error);
  if (online && !items.length) return null;
  return (
    <div className={cn("mb-4 rounded-xl border p-3 text-sm", online ? "border-amber-300 bg-amber-50 text-amber-900" : "border-slate-300 bg-slate-100 text-slate-800")} data-testid="offline-banner">
      <div className="flex items-center gap-2">
        {online ? <CloudOff className="h-5 w-5 shrink-0" /> : <WifiOff className="h-5 w-5 shrink-0" />}
        <p className="flex-1 font-semibold">
          {!online ? tr("You're offline. Deliveries you save stay on this phone and are sent when the network is back.") : tr("{n} deliveries waiting to send", { n: items.length })}
          {!online && items.length > 0 && <span className="block font-normal">{tr("{n} deliveries waiting to send", { n: items.length })}</span>}
        </p>
        {online && items.length > 0 && (
          <button type="button" disabled={busy} onClick={async () => { setBusy(true); await sync(); setBusy(false); }}
            className="inline-flex items-center gap-1 rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white disabled:opacity-60" data-testid="offline-sync">
            <RefreshCw className={cn("h-4 w-4", busy && "animate-spin")} />{tr("Send now")}
          </button>
        )}
      </div>
      {failed.length > 0 && (
        <ul className="mt-2 space-y-1">
          {failed.map((f) => (
            <li key={f.ref} className="flex items-center gap-2 rounded-lg bg-white/70 px-2 py-1">
              <span className="min-w-0 flex-1"><b>{f.customerName}</b> · {f.full} · <span className="text-red-700">{f.error}</span></span>
              <button type="button" aria-label={tr("Discard")} className="rounded p-1 text-red-700 hover:bg-red-50" onClick={() => window.confirm(tr("Discard this offline delivery?")) && discardOffline(f.ref)}><Trash2 className="h-4 w-4" /></button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
