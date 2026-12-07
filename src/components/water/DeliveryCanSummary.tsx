import { ArrowRight } from "lucide-react";
import { tr } from "@/i18n";

/** Cans a day, worked back from today's stock and the predicted run-out date. */
export function avgFromPrediction(stock: number, emptyDate: string | null | undefined): number | null {
  if (!emptyDate || stock <= 0) return null;
  const days = Math.round((new Date(emptyDate).getTime() - new Date(new Date().toISOString().slice(0, 10)).getTime()) / 86_400_000);
  return days > 0 ? Math.round((stock / days) * 10) / 10 : null;
}

/**
 * Live "before → after" can count shown while recording a delivery:
 * full cans with the customer, empty cans with them, and all of the supplier's cans there.
 */
export function DeliveryCanSummary({ fullNow, stockConfirmed, cansOut, given, takenBack, avgDaily }: {
  fullNow: number;
  stockConfirmed: boolean;
  cansOut: number | null | undefined;
  given: number;
  takenBack: number;
  avgDaily?: number | null;
}) {
  const fullAfter = (stockConfirmed ? fullNow : 0) + given;
  const outNow = Math.max(cansOut ?? 0, 0);
  const outAfter = Math.max(outNow + given - takenBack, 0);
  const emptyNow = stockConfirmed ? Math.max(outNow - fullNow, 0) : null;
  const emptyAfter = stockConfirmed ? Math.max(outAfter - fullAfter, 0) : null;
  const days = avgDaily && avgDaily > 0 ? Math.floor(fullAfter / avgDaily) : null;
  const row = (label: string, before: number | null, after: number | null, testid: string, strong = false) => (
    <div className="flex items-center justify-between gap-2 py-1.5" data-testid={testid}>
      <span className="text-muted-foreground">{label}</span>
      <span className={strong ? "font-bold" : "font-semibold"}>
        {before == null ? "?" : before}{" "}<ArrowRight className="inline h-3.5 w-3.5 text-muted-foreground" />{" "}{after == null ? "?" : after}
      </span>
    </div>
  );
  return (
    <div className="rounded-2xl bg-secondary p-3 text-sm" data-testid="delivery-can-summary">
      <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted-foreground">{tr("After this delivery")}</p>
      <div className="divide-y divide-border/60">
        {row(tr("Full cans with customer"), stockConfirmed ? fullNow : null, fullAfter, "sum-full", true)}
        {row(tr("Empty cans with customer"), emptyNow, emptyAfter, "sum-empty")}
        {row(tr("Your cans there (full + empty)"), outNow, outAfter, "sum-out")}
      </div>
      {!stockConfirmed && <p className="mt-1 text-xs text-muted-foreground">{tr("The customer's stock isn't confirmed yet, so full cans start from this delivery.")}</p>}
      {days != null && <p className="mt-1 text-xs text-muted-foreground">{tr("At {n} cans a day this lasts about {d} days.", { n: avgDaily ?? 0, d: days })}</p>}
    </div>
  );
}
