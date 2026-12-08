import { useQueryClient } from "@tanstack/react-query";
import { BadgeCheck, Clock } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Field, Input, Select } from "@/components/ui/input";
import { errorMessage } from "@/lib/errors";
import { supabase } from "@/lib/supabase";

const ACTIVE = ["ACTIVE", "VERIFIED", "BANK_VALIDATED"];

async function call(path: string, body: Record<string, unknown> = {}) {
  const { data, error } = await supabase.functions.invoke(`cashfree-vendor/${path}`, { body });
  if (error) {
    const ctx = (error as { context?: Response }).context;
    const detail = ctx ? await ctx.json().catch(() => null) : null;
    throw new Error(detail?.error ?? error.message);
  }
  return data as { status?: string | null };
}

/**
 * Owner adds a bank account (or UPI) once. Then customers can pay online: the water money is
 * sent to this account by Cashfree, the Waterdrop app fee stays with Waterdrop.
 * The bank details go to Cashfree only; Waterdrop never stores them.
 */
export function ReceivePaymentsCard() {
  const supplier = useSupplier();
  const { refresh, profile } = useAuth();
  const qc = useQueryClient();
  const [mode, setMode] = React.useState<"bank" | "upi">("bank");
  const [f, setF] = React.useState({ account_holder: supplier.owner_name ?? "", account_number: "", ifsc: "", vpa: "", pan: "", account_type: "Proprietorship" });
  const [busy, setBusy] = React.useState(false);
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });
  const status = supplier.cashfree_vendor_status;
  const active = status != null && ACTIVE.includes(status);

  const checkStatus = async () => {
    setBusy(true);
    try { await call("status"); await refresh(); qc.invalidateQueries(); } catch (e) { toast.error(errorMessage(e)); } finally { setBusy(false); }
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      await call("create", {
        name: supplier.business_name, email: supplier.email ?? profile?.email ?? "", phone: supplier.phone,
        account_holder: f.account_holder, pan: f.pan, account_type: f.account_type,
        ...(mode === "bank" ? { account_number: f.account_number, ifsc: f.ifsc } : { vpa: f.vpa }),
      });
      toast.success("Sent for verification. This usually takes a few minutes to a day.");
      await refresh();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (supplier.cashfree_vendor_id) {
    return (
      <div className="space-y-3 text-sm" data-testid="receive-payments">
        <p className="flex items-center gap-2 font-semibold">
          {active ? <BadgeCheck className="h-5 w-5 text-stock-ok" /> : <Clock className="h-5 w-5 text-amber-600" />}
          {active ? "Online payments are on" : `Being verified (${status ?? "in review"})`}
        </p>
        <p className="text-muted-foreground">
          {active
            ? "Customers can pay their water bill online. Your share goes straight to your bank account; the Waterdrop app fee is kept by Waterdrop, so you don't pass it on."
            : "Cashfree is checking your bank details. Customers see the online pay button once it's verified."}
        </p>
        {!active && <Button variant="outline" className="w-full" loading={busy} onClick={checkStatus}>Check status</Button>}
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="space-y-4 text-sm" data-testid="receive-payments">
      <p className="text-muted-foreground">
        Add the account where you want customer payments. Customers then pay online in one tap: your water money comes to this account,
        and the Waterdrop app fee goes to Waterdrop automatically. Your bank details go to Cashfree only.
      </p>
      <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Receive in">
        {(["bank", "upi"] as const).map((m) => (
          <button key={m} type="button" role="radio" aria-checked={mode === m} onClick={() => setMode(m)}
            className={`rounded-xl border-2 p-2.5 font-semibold ${mode === m ? "border-primary bg-secondary" : "border-border"}`}>
            {m === "bank" ? "Bank account" : "UPI ID"}
          </button>
        ))}
      </div>
      <Field label="Account holder name" htmlFor="rp-holder"><Input id="rp-holder" required value={f.account_holder} onChange={set("account_holder")} /></Field>
      {mode === "bank" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Account number" htmlFor="rp-acc"><Input id="rp-acc" required inputMode="numeric" autoComplete="off" value={f.account_number} onChange={set("account_number")} /></Field>
          <Field label="IFSC" htmlFor="rp-ifsc"><Input id="rp-ifsc" required autoCapitalize="characters" placeholder="SBIN0001234" value={f.ifsc} onChange={set("ifsc")} /></Field>
        </div>
      ) : (
        <Field label="UPI ID" htmlFor="rp-vpa"><Input id="rp-vpa" required autoCapitalize="none" placeholder="name@okaxis" value={f.vpa} onChange={set("vpa")} /></Field>
      )}
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label="PAN" htmlFor="rp-pan" hint="Needed by Cashfree for payouts"><Input id="rp-pan" required autoCapitalize="characters" maxLength={10} placeholder="ABCDE1234F" value={f.pan} onChange={set("pan")} /></Field>
        <Field label="Business type" htmlFor="rp-type">
          <Select id="rp-type" value={f.account_type} onChange={set("account_type")}>
            <option value="Proprietorship">Proprietorship</option><option value="Individual">Individual</option>
            <option value="Partnership">Partnership</option><option value="Private Limited">Private Limited</option>
          </Select>
        </Field>
      </div>
      <Button type="submit" className="w-full" loading={busy}>Turn on online payments</Button>
    </form>
  );
}
