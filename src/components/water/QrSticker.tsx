import { Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { errorMessage } from "@/lib/errors";
import { saveOrShareFile } from "@/lib/native";
import { tr } from "@/i18n";

const W = 800;
const H = 1060;

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

function fit(ctx: CanvasRenderingContext2D, text: string, max: number) {
  let t = text;
  while (ctx.measureText(t).width > max && t.length > 4) t = `${t.slice(0, -2)}…`;
  return t;
}

/** Printable sticker (PNG): Waterdrop header, big QR, customer name and address. */
export async function makeStickerPng(o: { url: string; name: string; line?: string }): Promise<Blob> {
  let svg = renderToStaticMarkup(<QRCodeSVG value={o.url} size={560} level="M" fgColor="#0b3f7a" bgColor="#ffffff" marginSize={2} />);
  // A standalone SVG image needs its namespace, or the browser refuses to draw it.
  if (!svg.includes("xmlns=")) svg = svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  const qr = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "#0b6bcb"; ctx.fillRect(0, 0, W, 150);
  ctx.fillStyle = "#ffffff"; ctx.font = "800 64px Inter, Arial, sans-serif"; ctx.textAlign = "center";
  ctx.fillText("💧 Waterdrop", W / 2, 100);
  ctx.drawImage(qr, (W - 560) / 2, 190, 560, 560);
  ctx.fillStyle = "#0f172a"; ctx.font = "800 46px Inter, Arial, sans-serif";
  ctx.fillText(fit(ctx, o.name, W - 80), W / 2, 820);
  if (o.line) { ctx.fillStyle = "#475569"; ctx.font = "500 30px Inter, Arial, sans-serif"; ctx.fillText(fit(ctx, o.line, W - 80), W / 2, 870); }
  ctx.fillStyle = "#0b6bcb"; ctx.font = "700 32px Inter, Arial, sans-serif";
  ctx.fillText("Delivery person: scan after refilling", W / 2, 960);
  ctx.strokeStyle = "#cbd5e1"; ctx.lineWidth = 6; ctx.setLineDash([18, 12]); ctx.strokeRect(3, 3, W - 6, H - 6);
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tr("Could not make the image")))), "image/png"));
}

/** "Download QR sticker" – print it and stick it where the cans are kept. */
export function StickerButton({ url, name, line, className }: { url: string; name: string; line?: string; className?: string }) {
  const [busy, setBusy] = React.useState(false);
  const run = async () => {
    setBusy(true);
    try {
      const blob = await makeStickerPng({ url, name, line });
      await saveOrShareFile(blob, `waterdrop-qr-${name.replace(/[^\w]+/g, "-").toLowerCase().slice(0, 40) || "customer"}.png`, "Waterdrop QR sticker");
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return <Button variant="outline" className={className ?? "w-full"} loading={busy} onClick={run}><Download />{" "}{tr("Download QR sticker")}</Button>;
}
