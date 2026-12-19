import { Mail, MapPin, Phone, Settings } from "lucide-react";
import * as React from "react";
import { Link } from "react-router-dom";
import { ACCOUNT_TYPES, useAuth } from "@/auth/AuthProvider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { MyQrCard } from "@/components/water/MyQrCard";
import { siteUrl } from "@/lib/native";
import { customerQrUrl } from "@/lib/qr";
import { tr } from "@/i18n";

const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", delivery: "Delivery staff" };

/** Round profile photo in the top bar; tapping it shows the person's QR and details. */
export function HeaderProfile() {
  const { profile, supplier, supplierRole, activeCustomer, activeAccount } = useAuth();
  const [open, setOpen] = React.useState(false);
  if (!profile) return null;
  const name = profile.full_name || activeCustomer?.customer_name || "Me";
  const settingsPath = supplier ? "/supplier/profile" : activeCustomer ? "/app/settings" : null;
  const line = (Icon: typeof Phone, text?: string | null) => text ? (
    <p className="flex items-start gap-2 text-sm"><Icon className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" /><span className="min-w-0 break-words">{text}</span></p>
  ) : null;
  return (
    <>
      <button type="button" data-tour="profile" onClick={() => setOpen(true)} aria-label={tr("My profile and QR")} className="rounded-full ring-offset-2 focus-visible:ring-2 focus-visible:ring-primary">
        <Avatar name={name} src={profile.avatar_url} className="h-9 w-9 text-xs" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        {open && (
          <DialogContent title={tr("My profile")}>
            <div className="space-y-4">
              {supplier ? (
                <MyQrCard value={`${siteUrl()}/join?code=${supplier.business_code}`} name={name}
                  subtitle={`${ROLE_LABEL[supplierRole ?? ""] ?? "Team"} · ${supplier.business_name}`} code={supplier.business_code}
                  hint={tr("New customers scan this to connect with your business.")} shareText={`Order water from ${supplier.business_name} on Waterdrop:`} />
              ) : activeCustomer ? (
                <MyQrCard value={customerQrUrl(siteUrl(), activeCustomer.id)} name={name}
                  subtitle={[activeAccount ? tr(ACCOUNT_TYPES[activeAccount.account_type].label) : null, activeCustomer.branch_name].filter(Boolean).join(" · ") || undefined}
                  hint={tr("Show this to the delivery person, or stick it where your cans are kept.")} sticker orderFor={activeCustomer.id} />
              ) : (
                <div className="flex items-center gap-3"><Avatar name={name} src={profile.avatar_url} /><p className="text-lg font-bold">{name}</p></div>
              )}
              <div className="space-y-2 rounded-xl bg-secondary p-3">
                {line(Phone, profile.phone ?? activeCustomer?.phone)}
                {line(Mail, profile.email)}
                {line(MapPin, supplier ? supplier.address : activeCustomer?.address)}
              </div>
              {settingsPath && (
                <Button variant="outline" className="w-full" asChild onClick={() => setOpen(false)}>
                  <Link to={settingsPath}><Settings />{" "}{tr("Edit profile & photo")}</Link>
                </Button>
              )}
            </div>
          </DialogContent>
        )}
      </Dialog>
    </>
  );
}
