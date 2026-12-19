import { QRCodeSVG } from "qrcode.react";
import { Share2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { openExternal } from "@/lib/native";
import { StickerButton } from "./QrSticker";
import { QrOrderButton } from "./QrOrderButton";
import { tr } from "@/i18n";

/** A person's own QR code with their name, shown on their profile. */
export function MyQrCard({ value, name, subtitle, hint, code, shareText, sticker, orderFor }: {
  value: string; name: string; subtitle?: string; hint: string; code?: string; shareText?: string; sticker?: boolean;
  /** Customer id: shows "Order my QR sticker" (the supplier prints and brings it). */
  orderFor?: string;
}) {
  return (
    <Card className="overflow-hidden">
      <div className="bg-gradient-to-br from-sky-500 to-blue-700 px-5 pb-16 pt-5 text-white">
        <p className="text-xs font-semibold uppercase tracking-wider text-white/80">{tr("My Waterdrop QR")}</p>
        <p className="mt-1 text-2xl font-extrabold">{name}</p>
        {subtitle && <p className="text-sm text-white/85">{subtitle}</p>}
      </div>
      <CardContent className="-mt-12 flex flex-col items-center gap-3 p-5 pt-0">
        <div className="rounded-2xl border bg-white p-4 shadow-md" aria-label={tr("My QR code")}>
          <QRCodeSVG value={value} size={200} fgColor="#0b5cad" level="M" />
        </div>
        {code && <p className="text-xl font-extrabold tracking-[0.3em] text-primary">{code}</p>}
        <p className="text-center text-sm text-muted-foreground">{hint}</p>
        {orderFor && <QrOrderButton customerId={orderFor} />}
        {sticker && <StickerButton url={value} name={name} line={subtitle} />}
        {shareText && (
          <Button variant="outline" className="w-full" onClick={() => openExternal(`https://wa.me/?text=${encodeURIComponent(`${shareText} ${value}`)}`)}>
            <Share2 />{" "}{tr("Share on WhatsApp")}
          </Button>
        )}
      </CardContent>
    </Card>
  );
}
