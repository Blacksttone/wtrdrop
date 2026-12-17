import { IndianRupee } from "lucide-react";
import { Field, Input } from "@/components/ui/input";
import { formatMoney } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { tr } from "@/i18n";

/** "Cash collected ₹" box on the delivery forms. `due` = what the customer owes (when the person may see money). */
export function CashField({ value, onChange, due }: { value: string; onChange: (v: string) => void; due?: number | null }) {
  const owes = due != null && Number(due) > 0 ? Number(due) : null;
  return (
    <Field label={tr("Cash collected (₹)")} htmlFor="cash"
      hint={owes ? `${tr("Due")} ${formatMoney(owes)} · ${tr("leave empty if no cash")}` : tr("Leave empty if no cash was paid")}>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <IndianRupee className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input id="cash" data-testid="cash-collected" type="number" inputMode="decimal" min={0} max={100000} step="1" placeholder="0"
            className="pl-9" value={value} onChange={(e) => onChange(e.target.value)} />
        </div>
        {owes && value !== String(owes) && (
          <button type="button" onClick={() => onChange(String(owes))}
            className="shrink-0 rounded-lg border border-primary/40 bg-primary/5 px-3 text-sm font-semibold text-primary">{tr("Full")} {formatMoney(owes)}</button>
        )}
      </div>
    </Field>
  );
}

/** Saves the cash after the delivery is saved. Returns the amount saved (0 when none). */
export async function saveCash(customerId: string, value: string): Promise<number> {
  const amount = Number(value);
  if (!value || !Number.isFinite(amount) || amount <= 0) return 0;
  await rpc("collect_cash", { p_customer_id: customerId, p_amount: amount, p_note: "Cash collected at delivery" });
  return amount;
}
