import { MessageCircle } from "lucide-react";
import type * as React from "react";
import { useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { openExternal } from "@/lib/native";
import { paymentReminderText, whatsappUrl } from "@/lib/reminder";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

/** "Remind on WhatsApp": opens the customer's chat with the bill balance typed in. Hidden with no phone or no dues. */
export function RemindButton({ customer, due, compact, className }: {
  customer: { customer_name: string; phone: string | null }; due: number | null | undefined; compact?: boolean; className?: string;
}) {
  const supplier = useSupplier();
  if (!customer.phone || due == null || Number(due) <= 0) return null;
  const open = (e: React.MouseEvent) => {
    e.preventDefault(); e.stopPropagation();
    openExternal(whatsappUrl(customer.phone!, paymentReminderText({
      customer: customer.customer_name, business: supplier.business_name, due: Number(due), upi: supplier.billing_info?.upi_id,
    })));
  };
  if (compact) {
    return (
      // A span, not a button: it sits inside other tappable rows (search results).
      <span role="button" tabIndex={0} onMouseDown={(e) => e.preventDefault()} onClick={open} data-testid="remind-whatsapp"
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") open(e as unknown as React.MouseEvent); }}
        className={cn("inline-flex cursor-pointer items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700", className)}>
        <MessageCircle className="h-3 w-3" />{tr("Remind")}
      </span>
    );
  }
  return <Button type="button" variant="outline" className={className} onClick={open} data-testid="remind-whatsapp"><MessageCircle />{" "}{tr("Remind to pay")}</Button>;
}
