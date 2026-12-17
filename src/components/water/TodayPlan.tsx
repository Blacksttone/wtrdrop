import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ChevronDown, ChevronUp, Route as RouteIcon, Truck } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useAction } from "@/lib/hooks";
import { rpc } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

export interface TodayPerson { user_id: string; name: string; role: string; orders: number; cans: number; loaded: number; trips: number; delivered: number; on_vehicle: number }
export interface TodayIssue { kind: string; order_id: string | null; customer_id: string | null; name: string; detail: string }
export interface Today {
  date: string; orders: number; cans_needed: number; not_accepted: number;
  delivered_count: number; delivered_cans: number; empties_collected: number; empties_expected: number;
  loaded: number; on_vehicle: number; load_more: number; spare: number;
  likely_customers: number; likely_cans: number; people: TodayPerson[]; issues: TodayIssue[];
}

/** Big number tile. */
function Tile({ label, value, hint, tone = "default" }: { label: string; value: number; hint?: string; tone?: "default" | "good" | "warn" | "bad" }) {
  return (
    <div className={cn("rounded-2xl p-3 text-center", {
      default: "bg-secondary", good: "bg-emerald-50 text-emerald-900", warn: "bg-amber-50 text-amber-900", bad: "bg-red-50 text-red-900",
    }[tone])}>
      <p className="text-xs font-semibold opacity-80">{label}</p>
      <p className="text-3xl font-extrabold tabular-nums">{value}</p>
      {hint && <p className="text-[11px] opacity-75">{hint}</p>}
    </div>
  );
}

const ISSUE_LINK = (i: TodayIssue) =>
  i.kind === "unassigned" || i.kind === "not_accepted" ? "/supplier/orders"
    : i.customer_id ? `/supplier/customers/${i.customer_id}` : "/supplier/route";

/** "I loaded N full cans" — number pad, one tap per trip. */
function LoadDialog({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient();
  const [n, setN] = React.useState("");
  const save = useAction(() => rpc("record_vehicle_load", { p_full_cans: Number(n) }), {
    success: tr("Load saved"),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["supplier-today"] }); onClose(); },
  });
  const valid = Number(n) >= 1 && Number(n) <= 1000;
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tr("Full cans loaded on the vehicle")} description={tr("Count the full cans you put on the vehicle for this trip.")}>
        <div className="space-y-3">
          <input autoFocus type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" aria-label={tr("Full cans loaded")}
            data-testid="load-cans" placeholder="0" value={n}
            onChange={(e) => setN(e.target.value.replace(/\D/g, "").slice(0, 4))}
            onKeyDown={(e) => { if (e.key === "Enter" && valid) save.mutate(undefined); }}
            className="h-20 w-full rounded-2xl border-2 border-primary/40 text-center text-5xl font-extrabold tabular-nums outline-none focus:border-primary" />
          <div className="flex flex-wrap justify-center gap-2">
            {[10, 20, 30, 40, 50].map((q) => (
              <button key={q} type="button" onClick={() => setN(String(q))}
                className={cn("rounded-full border px-3 py-1 text-sm font-semibold", n === String(q) ? "border-primary bg-primary text-white" : "hover:border-primary/50")}>{q}</button>
            ))}
          </div>
          <Button className="w-full" size="lg" disabled={!valid} loading={save.isPending} onClick={() => save.mutate(undefined)}>
            <Truck />{" "}{valid ? tr("Save {n} cans loaded", { n: Number(n) }) : tr("Save")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Today's water plan for the supplier: cans needed, delivered, on the vehicle,
 * how many more to load, empties, customers likely to need water, and what details are missing.
 */
export function TodayPlan() {
  const q = useQuery({ queryKey: ["supplier-today"], queryFn: () => rpc<Today>("supplier_today"), refetchInterval: 60_000 });
  const [loading, setLoading] = React.useState(false);
  const [open, setOpen] = React.useState(false);
  const t = q.data;
  if (!t) return null;
  const short = t.load_more > 0;
  const issues = t.issues ?? [];
  return (
    <Card className="mb-4 border-primary/30" data-testid="today-plan">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-center justify-between gap-2">
          <p className="font-bold">{tr("Today's water plan")}</p>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" asChild><Link to="/supplier/route" data-testid="open-route"><RouteIcon />{" "}{tr("Route")}</Link></Button>
            <Button size="sm" onClick={() => setLoading(true)} data-testid="add-load"><Truck />{" "}{tr("Add load")}</Button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Tile label={tr("To deliver")} value={t.cans_needed} hint={tr("{n} orders", { n: t.orders })} />
          <Tile label={tr("Delivered")} value={t.delivered_cans} hint={tr("{n} homes", { n: t.delivered_count })} tone="good" />
          <Tile label={tr("On the vehicle")} value={t.on_vehicle} hint={tr("Loaded {n} today", { n: t.loaded })} />
          {short
            ? <Tile label={tr("Load more")} value={t.load_more} hint={tr("Not enough on the vehicle")} tone="bad" />
            : <Tile label={tr("Spare on vehicle")} value={t.spare} hint={t.cans_needed ? tr("Enough cans loaded") : tr("No orders left")} tone="good" />}
        </div>

        <div className="space-y-1 rounded-xl bg-secondary/60 p-3 text-sm">
          <p>{tr("Empty cans to collect")}: <b>{t.empties_expected}</b> · {tr("collected")} <b>{t.empties_collected}</b></p>
          {t.likely_customers > 0 && (
            <p>{tr("May need water soon (no order yet)")}: <b>{t.likely_customers}</b> {tr("customers")}, ~<b>{t.likely_cans}</b> {tr("cans")}</p>
          )}
          {t.not_accepted > 0 && <p className="text-amber-800">{tr("Orders waiting for you to accept")}: <b>{t.not_accepted}</b></p>}
        </div>

        {t.people.length > 1 && (
          <div className="divide-y rounded-xl border text-sm">
            {t.people.map((p) => (
              <div key={p.user_id} className="flex items-center justify-between gap-2 p-2.5">
                <div className="min-w-0"><p className="truncate font-semibold">{p.name}</p>
                  <p className="text-xs text-muted-foreground">{tr("{n} orders", { n: p.orders })} · {tr("loaded")} {p.loaded}{p.trips > 1 ? ` (${p.trips} ${tr("trips")})` : ""}</p></div>
                <div className="text-right text-xs">
                  <p>{tr("To deliver")} <b>{p.cans}</b></p>
                  <p className={cn(p.on_vehicle < p.cans && "font-bold text-red-700")}>{tr("On vehicle")} <b>{p.on_vehicle}</b></p>
                </div>
              </div>
            ))}
          </div>
        )}

        {issues.length > 0 ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950" data-testid="plan-issues">
            <button type="button" className="flex w-full items-center gap-2 font-semibold" onClick={() => setOpen(!open)}>
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <span className="flex-1 text-left">{tr("{n} things to fix before you go", { n: issues.length })}</span>
              {open ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>
            {open && (
              <ul className="mt-2 space-y-1.5">
                {issues.map((i, k) => (
                  <li key={k}>
                    <Link to={ISSUE_LINK(i)} className="block rounded-lg bg-white/70 px-2.5 py-1.5 hover:bg-white">
                      <b>{i.name}</b> — {tr(i.detail)}
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ) : t.orders > 0 ? (
          <p className="flex items-center gap-2 text-sm font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" />{tr("All details are ready for today's deliveries.")}</p>
        ) : null}
      </CardContent>
      {loading && <LoadDialog onClose={() => setLoading(false)} />}
    </Card>
  );
}
