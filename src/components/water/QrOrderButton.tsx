import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Package, Printer, Truck } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import { tr } from "@/i18n";

type Row = { id: string; status: "requested" | "printing" | "delivered" | "cancelled"; created_at: string; delivered_at: string | null };

/** Customer: "Order my QR sticker" — the supplier prints it and brings it. Shows the order's progress. */
export function QrOrderButton({ customerId }: { customerId: string }) {
  const qc = useQueryClient();
  const [asking, setAsking] = React.useState(false);
  const [note, setNote] = React.useState("");
  const last = useQuery({
    queryKey: ["my-qr-order", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("qr_sticker_orders").select("id, status, created_at, delivered_at")
        .eq("customer_id", customerId).order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw error;
      return data as Row | null;
    },
  });
  const order = useAction(() => rpc("request_qr_sticker", { p_customer_id: customerId, p_note: note || null }), {
    success: tr("QR sticker ordered. Your supplier is told."),
    onSuccess: () => { setAsking(false); setNote(""); qc.invalidateQueries({ queryKey: ["my-qr-order", customerId] }); },
  });
  const o = last.data;
  const open = o && (o.status === "requested" || o.status === "printing");
  const steps = [
    { key: "requested", icon: Package, label: tr("Ordered") },
    { key: "printing", icon: Printer, label: tr("Printing") },
    { key: "delivered", icon: Truck, label: tr("Delivered") },
  ];
  const at = o ? (o.status === "delivered" ? 2 : o.status === "printing" ? 1 : 0) : -1;

  return (
    <div className="w-full space-y-2" data-testid="qr-order">
      {o && o.status !== "cancelled" && (
        <div className="rounded-xl border bg-secondary/50 p-3">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">{tr("QR sticker order")} · {formatDate(o.created_at, "d MMM")}</p>
          <div className="flex items-center">
            {steps.map((s, i) => (
              <React.Fragment key={s.key}>
                <span className={`flex flex-col items-center gap-1 text-[11px] font-semibold ${i <= at ? "text-primary" : "text-muted-foreground"}`}>
                  <span className={`flex h-8 w-8 items-center justify-center rounded-full ${i <= at ? "bg-primary text-white" : "bg-muted"}`}>
                    {i < at || (i === at && o.status === "delivered") ? <CheckCircle2 className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
                  </span>
                  {s.label}
                </span>
                {i < steps.length - 1 && <span className={`mx-1 mb-4 h-0.5 flex-1 ${i < at ? "bg-primary" : "bg-muted"}`} />}
              </React.Fragment>
            ))}
          </div>
        </div>
      )}
      {!open && (
        <Button className="w-full" onClick={() => setAsking(true)} data-testid="order-qr">
          <Package /> {o?.status === "delivered" ? tr("Order another QR sticker") : tr("Order my QR sticker")}
        </Button>
      )}
      {asking && (
        <Dialog open onOpenChange={(v) => !v && setAsking(false)}>
          <DialogContent title={tr("Order my QR sticker")} description={tr("Your water supplier prints your QR sticker and brings it with your next delivery.")}>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); order.mutate(undefined); }}>
              <Field label={tr("Note for the supplier (optional)")} htmlFor="qr-note">
                <Input id="qr-note" maxLength={300} placeholder={tr("e.g. Stick it near the kitchen")} value={note} onChange={(e) => setNote(e.target.value)} />
              </Field>
              <Button type="submit" className="w-full" size="lg" loading={order.isPending} data-testid="order-qr-confirm"><Package /> {tr("Order now")}</Button>
            </form>
          </DialogContent>
        </Dialog>
      )}
    </div>
  );
}
