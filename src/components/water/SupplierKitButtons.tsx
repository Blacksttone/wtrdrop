import { Download } from "lucide-react";
import * as React from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { saveOrShareFile, siteUrl } from "@/lib/native";
import type { KitItem, KitSupplier } from "@/lib/supplierKit";
import { tr } from "@/i18n";

/** Download the shop signboard (A3) and vehicle sticker (60 × 20 cm) as print-ready PDFs. */
export function SupplierKitButtons({ supplier }: { supplier: KitSupplier }) {
  const [busy, setBusy] = React.useState<KitItem | null>(null);
  const run = async (item: KitItem) => {
    setBusy(item);
    try {
      const { kitFileName, kitPdf } = await import("@/lib/supplierKit");
      await saveOrShareFile(await kitPdf(item, supplier, siteUrl()), kitFileName(item, supplier), item === "board" ? tr("Shop signboard") : tr("Vehicle sticker"));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  return (
    <div className="grid gap-2 sm:grid-cols-2" data-testid="supplier-kit">
      <Button variant="outline" loading={busy === "board"} disabled={!!busy} onClick={() => run("board")}><Download /> {tr("Shop signboard (A3)")}</Button>
      <Button variant="outline" loading={busy === "vehicle"} disabled={!!busy} onClick={() => run("vehicle")}><Download /> {tr("Vehicle sticker (60 × 20 cm)")}</Button>
    </div>
  );
}
