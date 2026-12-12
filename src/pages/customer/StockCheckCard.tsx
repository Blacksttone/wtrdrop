import { useQueryClient } from "@tanstack/react-query";
import { ClipboardCheck, Minus, Plus, X } from "lucide-react";
import * as React from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { useAuth } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { errorMessage } from "@/lib/errors";
import { rpc } from "@/lib/supabase";
import type { Customer } from "@/types/db";
import { tr } from "@/i18n";

const SIX_DAYS = 6 * 24 * 3600 * 1000;

/** Due when opened from the Sunday reminder, or on Sat/Sun when there was no count in the last 6 days. */
export function stockCheckDue(c: Pick<Customer, "last_stock_check_at">, now = new Date(), fromLink = false) {
  if (fromLink) return true;
  const weekend = now.getDay() === 0 || now.getDay() === 6;
  const last = c.last_stock_check_at ? new Date(c.last_stock_check_at).getTime() : 0;
  return weekend && now.getTime() - last >= SIX_DAYS;
}

/** "How many full cans do you have now?" — the count corrects the stock. */
export function StockCheckCard({ customer, current }: { customer: Customer; current: number }) {
  const qc = useQueryClient();
  const { refresh } = useAuth();
  const [params, setParams] = useSearchParams();
  const fromLink = params.get("stockcheck") === "1";
  const [hidden, setHidden] = React.useState(false);
  const [count, setCount] = React.useState(current);
  const [draft, setDraft] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [editing, setEditing] = React.useState(false);
  React.useEffect(() => setCount(current), [current]);
  if (hidden || !stockCheckDue(customer, new Date(), fromLink)) return null;
  const close = () => {
    setHidden(true);
    if (fromLink) { params.delete("stockcheck"); setParams(params, { replace: true }); }
  };
  const save = async (value = count) => {
    setBusy(true);
    try {
      const r = await rpc<{ change: number }>("customer_stock_check", { p_customer_id: customer.id, p_count: value });
      toast.success(r.change === 0 ? tr("Thanks! Your stock is correct.") : tr("Updated to {n} cans.", { n: value }));
      qc.invalidateQueries();
      await refresh();
      close();
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  if (!editing) {
    // One line: "Still 22 full cans?" — Yes / Change.
    return (
      <div className="flex items-center gap-2 rounded-xl bg-secondary/70 p-2.5 text-sm" data-testid="stock-check">
        <ClipboardCheck className="h-4 w-4 shrink-0 text-primary" />
        <p className="min-w-0 flex-1">{current > 0 ? tr("Weekly check: still {n} full cans?", { n: current }) : tr("How many full cans do you have now?")}</p>
        {current > 0 && <Button size="sm" loading={busy} onClick={() => save(current)}>{tr("Yes")}</Button>}
        <Button size="sm" variant={current > 0 ? "outline" : "default"} onClick={() => setEditing(true)}>{current > 0 ? tr("Change") : tr("Set")}</Button>
        <button type="button" aria-label={tr("Later")} onClick={close} className="p-1 text-muted-foreground"><X className="h-4 w-4" /></button>
      </div>
    );
  }
  return (
    <Card className="border-primary/40 bg-secondary/60">
      <CardContent className="space-y-3 p-4">
        <div className="flex items-start gap-3">
          <ClipboardCheck className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
          <p className="flex-1 text-sm">{tr("Count your")}{" "}<b>{tr("full")}</b>{" "}{tr("water cans and update. It keeps your \"runs out\" date right.")}</p>
          <button type="button" aria-label={tr("Later")} onClick={() => setEditing(false)} className="text-muted-foreground"><X className="h-4 w-4" /></button>
        </div>
        <div className="flex items-center justify-center gap-4">
          <Button type="button" size="icon" variant="outline" aria-label={tr("One less")} onClick={() => setCount(Math.max(0, count - 1))}><Minus /></Button>
          {/* Tap the number to type it with the keyboard. */}
          <input
            type="text" inputMode="numeric" pattern="[0-9]*" enterKeyHint="done" autoComplete="off"
            aria-label={tr("Full cans now")} data-testid="stock-count"
            className="w-24 rounded-xl border-2 border-dashed border-primary/40 bg-white/70 py-1 text-center text-4xl font-extrabold tabular-nums outline-none focus:border-solid focus:border-primary"
            value={draft ?? String(count)}
            placeholder={String(count)}
            onFocus={() => setDraft("")} /* clears for a fresh number; the old count stays as a hint */
            onChange={(e) => {
              const digits = e.target.value.replace(/\D/g, "").slice(0, 4);
              setDraft(digits);
              if (digits !== "") setCount(Math.min(1000, Number(digits)));
            }}
            onBlur={() => setDraft(null)}
            onKeyDown={(e) => { if (e.key === "Enter") (e.target as HTMLInputElement).blur(); }}
          />
          <Button type="button" size="icon" variant="outline" aria-label={tr("One more")} onClick={() => setCount(Math.min(1000, count + 1))}><Plus /></Button>
        </div>
        <Button className="w-full" loading={busy} onClick={() => save()}>{tr("Update to {n} cans", { n: count })}</Button>
      </CardContent>
    </Card>
  );
}
