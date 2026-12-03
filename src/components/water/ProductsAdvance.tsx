import { useQueryClient } from "@tanstack/react-query";
import * as React from "react";
import { useSupplier } from "@/auth/AuthProvider";
import { EditableSection } from "@/components/ui/editable-section";
import { Field, Input, Switch } from "@/components/ui/input";
import { useAction } from "@/lib/hooks";
import { PRODUCT_CODES, useProducts } from "@/lib/products";
import { rpc } from "@/lib/supabase";
import { tr } from "@/i18n";

/** Owner: bottle cases on sale and the one-time join advance for new customers. */
export function ProductsAdvanceEditor({ joinAdvance }: { joinAdvance: number }) {
  const supplier = useSupplier();
  const qc = useQueryClient();
  const products = useProducts(supplier.id, false);
  const init = () => ({
    advance: String(joinAdvance ?? 0),
    items: PRODUCT_CODES.map((c) => {
      const p = products.data?.find((x) => x.code === c.code);
      return { code: c.code, label: c.label, active: p?.active ?? false, bottles: String(p?.bottles_per_case ?? c.bottles), price: p ? String(p.price) : "" };
    }),
  });
  const [f, setF] = React.useState(init);
  React.useEffect(() => { if (products.data) setF(init()); }, [products.data, joinAdvance]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = useAction(async () => {
    await rpc("set_join_advance", { p_amount: Number(f.advance) || 0 });
    for (const i of f.items) {
      const existing = products.data?.some((p) => p.code === i.code);
      if (!i.active && !existing) continue;
      await rpc("upsert_product", { p_code: i.code, p_bottles_per_case: Number(i.bottles) || 1, p_price: Number(i.price) || 0, p_active: i.active });
    }
  }, { success: tr("Saved"), onSuccess: () => qc.invalidateQueries() });
  const setItem = (idx: number, patch: Partial<(typeof f.items)[number]>) => setF({ ...f, items: f.items.map((x, i) => (i === idx ? { ...x, ...patch } : x)) });
  return (
    <EditableSection title={tr("Bottle cases & join advance")} description={tr("Sell 1 L / 500 ml bottle cases along with 20 L cans, and ask new customers for a one-time advance.")}
      onSave={() => save.mutateAsync(undefined)} onCancel={() => setF(init())} saving={save.isPending}>
      {f.items.map((i, idx) => (
        <div key={i.code} className="space-y-3 rounded-xl border p-3">
          <div className="flex items-center justify-between">
            <p className="font-semibold">{i.label}</p>
            <Switch id={`on-${i.code}`} label={`Sell ${i.label}`} checked={i.active} onChange={(v) => setItem(idx, { active: v })} />
          </div>
          {i.active && (
            <div className="grid grid-cols-2 gap-3">
              <Field label={tr("Bottles in a case")} htmlFor={`b-${i.code}`}><Input id={`b-${i.code}`} type="number" min={1} max={200} required value={i.bottles} onChange={(e) => setItem(idx, { bottles: e.target.value })} /></Field>
              <Field label={tr("Price per case (₹)")} htmlFor={`p-${i.code}`}><Input id={`p-${i.code}`} type="number" min={0} step="0.5" required value={i.price} onChange={(e) => setItem(idx, { price: e.target.value })} /></Field>
            </div>
          )}
        </div>
      ))}
      <Field label={tr("Join advance for new customers (₹)")} htmlFor="adv" hint={tr("One time, not refundable. New customers pay it before their first order. 0 = no advance.")}>
        <Input id="adv" type="number" min={0} max={100000} step="1" value={f.advance} onChange={(e) => setF({ ...f, advance: e.target.value })} />
      </Field>
    </EditableSection>
  );
}
