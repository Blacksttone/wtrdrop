import { LogOut } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { useAuth, useSupplier } from "@/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/states";
import { MyQrCard } from "@/components/water/MyQrCard";
import { QrScanButton } from "@/components/water/QrScanButton";
import { siteUrl } from "@/lib/native";
import { DeleteAccountCard } from "@/components/layout/DeleteAccount";
import { parseCustomerQr } from "@/lib/qr";

const ROLE_LABEL: Record<string, string> = { owner: "Owner", manager: "Manager", delivery: "Delivery staff" };

/** Supplier owner / co-worker profile: their QR (customers scan it to connect) and a customer QR scanner. */
export default function SupplierProfile() {
  const { profile, supplierRole, signOut } = useAuth();
  const supplier = useSupplier();
  const navigate = useNavigate();
  return (
    <div className="mx-auto max-w-md space-y-4">
      <PageHeader title="My profile" />
      <MyQrCard value={`${siteUrl()}/join?code=${supplier.business_code}`} name={profile?.full_name ?? ""}
        subtitle={`${ROLE_LABEL[supplierRole ?? ""] ?? "Team"} · ${supplier.business_name}`} code={supplier.business_code}
        hint="New customers scan this to connect with your business in the Waterdrop app."
        shareText={`Order water from ${supplier.business_name} on Waterdrop:`} />
      <Card><CardContent className="space-y-3 p-4">
        <p className="font-semibold">At a customer's door?</p>
        <p className="text-sm text-muted-foreground">Scan the QR in their Waterdrop app (Settings) to open their account straight away.</p>
        <ScanCustomer onOpen={(id) => navigate(`/supplier/customers/${id}`)} />
      </CardContent></Card>
      <Card><CardContent className="space-y-1 p-4 text-sm">
        {profile?.email && <p><span className="text-muted-foreground">Email:</span> {profile.email}</p>}
        {profile?.phone && <p><span className="text-muted-foreground">Phone:</span> {profile.phone}</p>}
        <Button variant="outline" className="mt-3 w-full" onClick={() => signOut()}><LogOut /> Sign out</Button>
      </CardContent></Card>
      <DeleteAccountCard isOwner={supplierRole === "owner"} />
    </div>
  );
}

export function ScanCustomer({ onOpen }: { onOpen: (customerId: string) => void }) {
  return (
    <QrScanButton label="Scan customer QR" onResult={(text) => {
      const id = parseCustomerQr(text);
      if (!id) return toast.error("This is not a Waterdrop customer QR.");
      onOpen(id);
    }} />
  );
}
