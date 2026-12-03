import { useLocation, useNavigate } from "react-router-dom";
import { ScanCustomer } from "@/pages/supplier/Profile";
import { tr } from "@/i18n";

/** Big "Scan QR" button at the bottom of every supplier screen (not on the scan screen itself). */
export function ScanFab() {
  const navigate = useNavigate();
  const { pathname } = useLocation();
  if (pathname.startsWith("/supplier/scan/")) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-0 z-30 flex justify-center p-4 pb-[max(1rem,env(safe-area-inset-bottom))] print:hidden">
      <div className="pointer-events-auto" data-tour="scan">
        <ScanCustomer label={tr("Scan QR")} size="lg" variant="default"
          className="h-14 rounded-full px-8 text-base shadow-lg shadow-primary/30 [&_svg]:size-6"
          onOpen={(id) => navigate(`/supplier/scan/${id}`, { state: { scannedId: id } })} />
      </div>
    </div>
  );
}
