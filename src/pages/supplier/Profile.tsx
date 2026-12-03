import { BookOpen, RotateCcw, ScrollText, LogOut, Mail, Phone, QrCode, Settings, Trash2 } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import * as React from "react";
import { EditProfileDialog, ProfilePhoto } from "@/components/layout/ProfilePhoto";
import { resetTours } from "@/components/tour/PageTour";
import { SettingsButton, SettingsGroup, SettingsLink, SettingsSheet } from "@/components/ui/settings-list";
import { PageHeader } from "@/components/ui/states";
import { MyQrCard } from "@/components/water/MyQrCard";
import { QrScanButton } from "@/components/water/QrScanButton";
import { siteUrl } from "@/lib/native";
import { DeleteAccountCard } from "@/components/layout/DeleteAccount";
import { parseCustomerQr } from "@/lib/qr";

const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", delivery: "Delivery staff" };

/** Supplier owner / co-worker profile: photo, customer QR scanner, their own QR and account basics. */
export default function SupplierProfile() {
  const { profile, supplierRole, signOut } = useAuth();
  const supplier = useSupplier();
  const navigate = useNavigate();
  const [editing, setEditing] = React.useState(false);
  return (
    <div className="mx-auto max-w-md space-y-5">
      <PageHeader title="My profile" />
      <ProfilePhoto name={profile?.full_name ?? ""} subtitle={`${ROLE_LABEL[supplierRole ?? ""] ?? "Team"} · ${supplier.business_name}`} />
      <ScanCustomer size="lg" className="w-full" onOpen={(id) => navigate(`/supplier/scan/${id}`, { state: { scannedId: id } })} />
      <SettingsGroup title="Me">
        <SettingsSheet icon={QrCode} label="My QR for new customers">
          <div><MyQrCard value={`${siteUrl()}/join?code=${supplier.business_code}`} name={profile?.full_name ?? ""}
            subtitle={`${ROLE_LABEL[supplierRole ?? ""] ?? "Team"} · ${supplier.business_name}`} code={supplier.business_code}
            hint="New customers scan this to connect with your business in the Waterdrop app."
            shareText={`Order water from ${supplier.business_name} on Waterdrop:`} /></div>
        </SettingsSheet>
        <SettingsButton icon={Phone} label="Name & mobile" value={profile?.phone ?? "Add"} onClick={() => setEditing(true)} />
        {profile?.email && <SettingsSheet icon={Mail} label="Email" value={profile.email}><p className="break-all text-sm">{profile.email}</p></SettingsSheet>}
      </SettingsGroup>
      <SettingsGroup>
        {supplierRole === "owner" && <SettingsLink to="/supplier/settings" icon={Settings} label="Business settings" />}
        <SettingsLink to="/guide?for=supplier" icon={BookOpen} label="App guide & demo video" />
        <SettingsLink to="/guidelines" icon={ScrollText} label="Rules & policies" />
        <SettingsButton icon={RotateCcw} label="Show page tips again" onClick={() => { resetTours(); toast.success("Tips will show again on each page"); }} />
        <SettingsButton icon={LogOut} label="Sign out" onClick={() => signOut()} />
      </SettingsGroup>
      <SettingsGroup>
        <SettingsSheet icon={Trash2} tone="danger" label="Delete account"><DeleteAccountCard isOwner={supplierRole === "owner"} /></SettingsSheet>
      </SettingsGroup>
      {editing && <EditProfileDialog onClose={() => setEditing(false)} />}
    </div>
  );
}

export function ScanCustomer({ onOpen, label = "Scan customer QR", className, size, variant }: {
  onOpen: (customerId: string) => void; label?: string; className?: string; size?: "default" | "sm" | "lg" | "xl"; variant?: "default" | "outline";
}) {
  return (
    <QrScanButton label={label} className={className} size={size} variant={variant}
      scanTitle="Scan customer QR" scanHint="Point the camera at the Waterdrop QR sticker at the customer's place." onResult={(text) => {
      const id = parseCustomerQr(text);
      if (!id) return toast.error("This is not a Waterdrop customer QR.");
      onOpen(id);
    }} />
  );
}
