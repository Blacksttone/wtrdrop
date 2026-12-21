import { Check, Download } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { errorMessage } from "@/lib/errors";
import { saveOrShareFile } from "@/lib/native";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import { DEFAULT_STICKER, STICKER_DESIGNS, STICKER_H, STICKER_W } from "./stickerDesigns";

const PICK_KEY = "wd-sticker-design";

function loadImage(src: string) {
  return new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
}

/** QR as viewBox + inner markup, ready to drop into a design. */
function qrParts(url: string) {
  const svg = renderToStaticMarkup(<QRCodeSVG value={url} size={400} level="M" fgColor="#0b3f7a" bgColor="#ffffff" marginSize={2} />);
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1] ?? "0 0 400 400";
  const inner = svg.replace(/^<svg[^>]*>/, "").replace(/<\/svg>$/, "");
  return { viewBox, inner };
}

/** The sticker as an SVG string (also used for the picker previews). */
export function stickerSvg(o: { url: string; name: string; line?: string; design?: string }) {
  const d = STICKER_DESIGNS.find((x) => x.id === o.design) ?? STICKER_DESIGNS[0];
  return d.svg({ qr: qrParts(o.url), name: o.name, line: o.line });
}

const svgUrl = (svg: string) => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Printable sticker (PNG, 800 × 1060): prints at 75 × 99.5 mm. */
export async function makeStickerPng(o: { url: string; name: string; line?: string; design?: string }, type: "image/png" | "image/jpeg" = "image/png"): Promise<Blob> {
  const img = await loadImage(svgUrl(stickerSvg(o)));
  const c = document.createElement("canvas");
  c.width = STICKER_W; c.height = STICKER_H;
  const ctx = c.getContext("2d")!;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, c.width, c.height);
  ctx.drawImage(img, 0, 0, c.width, c.height);
  return await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error(tr("Could not make the image")))), type, 0.9));
}

export function savedDesign() {
  try { const v = localStorage.getItem(PICK_KEY); return STICKER_DESIGNS.some((d) => d.id === v) ? v! : DEFAULT_STICKER; } catch { return DEFAULT_STICKER; }
}

/** "Download QR sticker": pick one of 10 designs, then save / share the PNG to print. */
export function StickerButton({ url, name, line, className }: { url: string; name: string; line?: string; className?: string }) {
  const [open, setOpen] = React.useState(false);
  const [pick, setPick] = React.useState(savedDesign);
  const [busy, setBusy] = React.useState(false);
  const previews = React.useMemo(
    () => (open ? STICKER_DESIGNS.map((d) => ({ id: d.id, label: d.label, src: svgUrl(stickerSvg({ url, name, line, design: d.id })) })) : []),
    [open, url, name, line],
  );
  const run = async () => {
    setBusy(true);
    try {
      try { localStorage.setItem(PICK_KEY, pick); } catch { /* ignore */ }
      const blob = await makeStickerPng({ url, name, line, design: pick });
      await saveOrShareFile(blob, `waterdrop-qr-${name.replace(/[^\w]+/g, "-").toLowerCase().slice(0, 40) || "customer"}.png`, "Waterdrop QR sticker");
      setOpen(false);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <Button variant="outline" className={className ?? "w-full"} onClick={() => setOpen(true)} data-testid="sticker-open"><Download />{" "}{tr("Download QR sticker")}</Button>
      {open && (
        <Dialog open onOpenChange={(o) => !o && setOpen(false)}>
          <DialogContent title={tr("Choose a sticker design")} description={tr("Print it 75 mm wide. It fits the Waterdrop QR holder.")}>
            <div className="grid max-h-[55vh] grid-cols-2 gap-3 overflow-y-auto p-1 sm:grid-cols-3" role="radiogroup" aria-label={tr("Sticker design")}>
              {previews.map((p) => (
                <button key={p.id} type="button" role="radio" aria-checked={pick === p.id} onClick={() => setPick(p.id)} data-testid={`sticker-${p.id}`}
                  className={cn("relative overflow-hidden rounded-xl border-2 bg-white text-left", pick === p.id ? "border-primary ring-2 ring-primary/30" : "border-border")}>
                  <img src={p.src} alt={p.label} className="aspect-[800/1060] w-full" loading="lazy" />
                  <span className="block truncate px-2 py-1 text-xs font-semibold">{tr(p.label)}</span>
                  {pick === p.id && <span className="absolute right-1.5 top-1.5 rounded-full bg-primary p-1 text-white"><Check className="h-3.5 w-3.5" /></span>}
                </button>
              ))}
            </div>
            <Button className="mt-3 w-full" size="lg" loading={busy} onClick={run} data-testid="sticker-download"><Download />{" "}{tr("Download this design")}</Button>
          </DialogContent>
        </Dialog>
      )}
    </>
  );
}
