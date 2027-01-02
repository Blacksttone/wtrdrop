import { Check, ChevronRight } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import { Card, CardContent } from "@/components/ui/card";
import { useCustomerList } from "@/pages/supplier/dialogs";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

const SHARED_KEY = "wd-invite-shared";
export const markInviteShared = () => { try { localStorage.setItem(SHARED_KEY, "1"); } catch { /* private mode */ } };
const inviteShared = () => { try { return localStorage.getItem(SHARED_KEY) === "1"; } catch { return false; } };

/**
 * "Getting started" card for a new supplier owner: UPI ID, first customer, invite link.
 * Each step ticks itself when done; the card goes away when all three are done.
 */
export function SupplierChecklist() {
  const supplier = useSupplier();
  const { profile } = useAuth();
  const customers = useCustomerList();
  if (supplier.owner_id !== profile?.id || !customers.data) return null;
  const count = customers.data.length;
  const steps = [
    { key: "upi", done: Boolean(supplier.billing_info?.upi_id?.trim()), label: tr("Add your UPI ID"), hint: tr("Customers pay you in one tap"), to: "/supplier/settings?upi=1" },
    { key: "first", done: count > 0, label: tr("Add your first customer"), hint: tr("Name, phone and address"), to: "/supplier/customers?add=1" },
    { key: "invite", done: count > 1 || inviteShared(), label: tr("Share your invite link"), hint: tr("Send it to customers on WhatsApp"), to: "/supplier/customers?invite=1" },
  ];
  const left = steps.filter((s) => !s.done).length;
  if (!left) return null;
  return (
    <Card className="mb-4 border-primary/40" data-testid="supplier-checklist">
      <CardContent className="p-3">
        <div className="mb-2 flex items-center justify-between">
          <p className="text-sm font-semibold">{tr("Get started")}</p>
          <p className="text-xs text-muted-foreground">{tr("{done} of {all} done", { done: steps.length - left, all: steps.length })}</p>
        </div>
        <ol className="divide-y">
          {steps.map((s, i) => (
            <li key={s.key}>
              <Link to={s.to} onClick={() => { if (s.key === "invite") markInviteShared(); }}
                className={cn("flex items-center gap-3 py-2", s.done && "pointer-events-none")} aria-disabled={s.done} data-testid={`step-${s.key}`}>
                <span className={cn("flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold",
                  s.done ? "bg-stock-ok text-white" : "border-2 border-primary text-primary")}>
                  {s.done ? <Check className="h-3.5 w-3.5" /> : i + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-medium", s.done && "text-muted-foreground line-through")}>{s.label}</span>
                  {!s.done && <span className="block text-xs text-muted-foreground">{s.hint}</span>}
                </span>
                {!s.done && <ChevronRight className="h-4 w-4 text-muted-foreground" />}
              </Link>
            </li>
          ))}
        </ol>
      </CardContent>
    </Card>
  );
}
