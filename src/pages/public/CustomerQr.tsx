import { Link, Navigate, useParams } from "react-router-dom";
import { useAuth } from "@/auth/AuthProvider";
import { Logo } from "@/components/brand/Logo";
import { Button } from "@/components/ui/button";
import { FullPageLoader } from "@/auth/guards";

/** Opened when a customer's QR is scanned with a phone camera. Suppliers go straight to the customer. */
export default function CustomerQr() {
  const { id = "" } = useParams();
  const { session, profile, ready, loadingProfile } = useAuth();
  if (!ready || loadingProfile) return <FullPageLoader />;
  if (profile?.role === "supplier") return <Navigate to={`/supplier/scan/${id}`} replace state={{ scannedId: id }} />;
  if (profile?.role === "customer") return <Navigate to="/app" replace />;
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <Logo size="lg" />
      <h1 className="text-2xl font-bold">Waterdrop customer QR</h1>
      <p className="max-w-sm text-muted-foreground">Water suppliers: log in to open this customer's account.</p>
      {!session && <Button asChild><Link to={`/login?next=${encodeURIComponent(`/c/${id}`)}`}>Log in</Link></Button>}
    </div>
  );
}
