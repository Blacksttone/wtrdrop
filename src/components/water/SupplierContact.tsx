import { useQuery } from "@tanstack/react-query";
import { BadgeCheck, MapPin, MessageCircle, Phone } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { openExternal } from "@/lib/native";
import { supabase } from "@/lib/supabase";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";

export interface SupplierContact {
  id: string; business_name: string; owner_name: string; phone: string; address: string; logo_url: string | null; verified_at: string | null;
}

/** The customer's water supplier: name, photo/logo and the mobile number they registered with. */
export function useSupplierContact(supplierId: string | null | undefined) {
  return useQuery({
    queryKey: ["supplier-contact", supplierId],
    enabled: Boolean(supplierId),
    staleTime: 10 * 60_000,
    queryFn: async () => {
      const [{ data, error }, v] = await Promise.all([
        supabase.from("suppliers").select("id, business_name, owner_name, phone, address, logo_url").eq("id", supplierId!).single(),
        supabase.from("supplier_verification").select("verified_at").eq("supplier_id", supplierId!).maybeSingle(),
      ]);
      if (error) throw error;
      return { ...data, verified_at: v.data?.verified_at ?? null } as SupplierContact;
    },
  });
}

const digits = (phone: string) => phone.replace(/[^\d+]/g, "");
/** WhatsApp needs the country code; Indian 10-digit numbers get 91. */
const waNumber = (phone: string) => { const d = phone.replace(/\D/g, ""); return d.length === 10 ? `91${d}` : d; };

export function callSupplier(phone: string) { openExternal(`tel:${digits(phone)}`); }

/** Small "Call supplier" button (calls the supplier's registered mobile number). */
export function CallSupplierButton({ supplierId, className, label = "Call supplier" }: { supplierId: string; className?: string; label?: string }) {
  const s = useSupplierContact(supplierId).data;
  if (!s?.phone) return null;
  return (
    <Button type="button" variant="outline" size="sm" className={className} onClick={() => callSupplier(s.phone)} aria-label={`Call ${s.business_name}`}>
      <Phone /> {label}
    </Button>
  );
}

/** "Your water supplier" card with Call and WhatsApp buttons. */
export function SupplierCard({ supplierId, className, flat = false }: { supplierId: string; className?: string; flat?: boolean }) {
  const { data: s } = useSupplierContact(supplierId);
  if (!s) return null;
  const body = (
    <div className="space-y-3">
      <div className="flex items-center gap-3">
        <Avatar name={s.business_name} src={s.logo_url} className="h-12 w-12" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-medium text-muted-foreground">{tr("Your water supplier")}</p>
          <p className="flex items-center gap-1 truncate font-bold">{s.business_name}{s.verified_at && <BadgeCheck className="h-4 w-4 shrink-0 text-primary" aria-label={tr("Verified")} />}</p>
          <p className="truncate text-xs text-muted-foreground">{s.owner_name} · {s.phone}</p>
        </div>
      </div>
      {s.address && <p className="flex items-start gap-1.5 text-xs text-muted-foreground"><MapPin className="mt-0.5 h-3.5 w-3.5 shrink-0" />{s.address}</p>}
      <div className="grid grid-cols-2 gap-2">
        <Button type="button" onClick={() => callSupplier(s.phone)}><Phone />{" "}{tr("Call")}</Button>
        <Button type="button" variant="outline" onClick={() => openExternal(`https://wa.me/${waNumber(s.phone)}`)}><MessageCircle />{" "}{tr("WhatsApp")}</Button>
      </div>
    </div>
  );
  if (flat) return <div className={className}>{body}</div>;
  return <Card className={cn(className)}><CardContent className="p-4">{body}</CardContent></Card>;
}
