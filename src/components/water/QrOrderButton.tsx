import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Home, Package, Printer, Truck } from "lucide-react";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Field, Input } from "@/components/ui/input";
import { formatDate } from "@/lib/format";
import { useAction } from "@/lib/hooks";
import { rpc, supabase } from "@/lib/supabase";
import { tr } from "@/i18n";

type Status = "requested" | "accepted" | "preparing" | "printing" | "shipped" | "delivered" | "cancelled";
type Row = { id: string; status: Status; due_on: string | null; created_at: string; delivered_at: string | null };

/** Ordered → Printing → On the way → In place, as four dots. */
export function QrProgress({ status, shippedLabel, doneLabel }: { status: Status; shippedLabel?: string; doneLabel?: string }) {
  const steps = [
    { icon: Package, label: tr("Ordered") },
    { icon: Printer, label: status === "accepted" || status === "preparing" ? tr("Preparing") : tr("Printing") },
    { icon: Truck, label: shippedLabel ?? tr("On the way") },
    { icon: Home, label: doneLabel ?? tr("In place") },
  ];
  const at = status === "delivered" ? 3 : status === "shipped" ? 2 : status === "printing" || status === "preparing" || status === "accepted" ? 1 : 0;
  return (
    <div className="flex items-center" data-testid="qr-progress">
      {steps.map((s, i) => (
        <React.Fragment key={i}>
          <span className={`flex w-14 flex-col items-center gap-1 text-center text-[11px] font-semibold leading-tight ${i <= at ? "text-primary" : "text-muted-foreground"}`}>
            <span className={`flex h-8 w-8 items-center justify-center rounded-full ${i <= at ? "bg-primary text-white" : "bg-muted"}`}>
              {i < at || status === "delivered" ? <CheckCircle2 className="h-4 w-4" /> : <s.icon className="h-4 w-4" />}
            </span>
            {s.label}
          </span>
          {i < steps.length - 1 && <span className={`mb-6 h-0.5 flex-1 ${i < at ? "bg-primary" : "bg-muted"}`} />}
        </React.Fragment>
      ))}
    </div>
  );
}

/**
 * Customer: their QR sticker is ordered automatically when they join; Waterdrop sends it to their
 * water supplier, who pastes it at their place. Shows the progress, and lets them order again.
 */
export function QrOrderButton({ customerId }: { customerId: string }) {
  const qc = useQueryClient();
  const [asking, setAsking] = React.useState(false);
  const [note, setNote] = React.useState("");
  const last = useQuery({
    queryKey: ["my-qr-order", customerId],
    queryFn: async () => {
      const { data, error } = await supabase.from("qr_sticker_orders").select("id, status, due_on, created_at, delivered_at")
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
  const open = o && (["requested", "accepted", "preparing", "printing", "shipped"].includes(o.status));

  return (
    <div className="w-full space-y-2" data-testid="qr-order">
      {o && o.status !== "cancelled" && (
        <div className="rounded-xl border bg-secondary/50 p-3">
          <p className="mb-2 text-xs font-semibold text-muted-foreground">
            {open ? (o.due_on ? tr("Your QR sticker reaches you by {date}", { date: formatDate(o.due_on, "d MMM") }) : tr("QR sticker order")) : tr("Your QR sticker is in place")}
          </p>
          <QrProgress status={o.status} />
          {open && <p className="mt-2 text-xs text-muted-foreground">{tr("Waterdrop prints it and sends it to your water supplier, who pastes it at your place.")}</p>}
        </div>
      )}
      {!open && !last.isLoading && (
        <Button variant={o ? "outline" : "default"} className="w-full" onClick={() => setAsking(true)} data-testid="order-qr">
          <Package /> {o ? tr("Lost or damaged? Order a new sticker") : tr("Order my QR sticker")}
        </Button>
      )}
      {asking && (
        <Dialog open onOpenChange={(v) => !v && setAsking(false)}>
          <DialogContent title={tr("Order my QR sticker")} description={tr("Waterdrop prints it and sends it to your water supplier, who pastes it at your place.")}>
            <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); order.mutate(undefined); }}>
              <Field label={tr("Note (optional)")} htmlFor="qr-note">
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
