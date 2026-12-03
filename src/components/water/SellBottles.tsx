import * as React from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { todayISO } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { useProducts } from "@/lib/products";
import { rpc } from "@/lib/supabase";
import { tr } from "@/i18n";

/** Supplier hands over bottle cases without an order (billed on the monthly bill). */
export function SellBottlesDialog({ customerId, onClose }: { customerId: string; onClose: () => void }) {
  const supplier = useSupplier();
  const qc = useQueryClient();
  const products = useProducts(supplier.id);
  const [q, setQ] = React.useState<Record<string, string>>({});
  const [date, setDate] = React.useState(todayISO());
  const save = useAction(async () => {
    for (const p of products.data ?? []) {
      const n = Number(q[p.id]);
      if (n > 0) await rpc("record_product_sale", { p_customer_id: customerId, p_product_id: p.id, p_quantity: n, p_date: date });
    }
  }, { success: tr("Bottle cases recorded. They will be on the monthly bill."), onSuccess: () => { qc.invalidateQueries(); onClose(); } });
  const total = (products.data ?? []).reduce((a, p) => a + (Number(q[p.id]) || 0) * Number(p.price), 0);
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent title={tr("Bottle cases delivered")} description={tr("Added to this customer's monthly bill.")}>
        {!products.data?.length ? <p className="text-sm text-muted-foreground">{tr("Turn on bottle cases in Business Settings first.")}</p> : (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); save.mutate(undefined); }}>
            {products.data.map((p) => (
              <Field key={p.id} label={p.name} htmlFor={`sb-${p.code}`} hint={`₹${p.price} a case`}>
                <Input id={`sb-${p.code}`} type="number" inputMode="numeric" min={0} max={1000} placeholder="0" value={q[p.id] ?? ""} onChange={(e) => setQ({ ...q, [p.id]: e.target.value })} />
              </Field>
            ))}
            <Field label={tr("Date")} htmlFor="sb-date"><Input id="sb-date" type="date" max={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} /></Field>
            <Button type="submit" className="w-full" disabled={total <= 0} loading={save.isPending}>{tr("Save · ₹")}{total.toFixed(2)}</Button>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
