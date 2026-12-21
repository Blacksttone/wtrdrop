import { jsPDF } from "jspdf";
import { makeStickerPng } from "@/components/water/QrSticker";

export type StickerItem = { url: string; name: string; line?: string };

const blobToDataUrl = (b: Blob) => new Promise<string>((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result)); r.onerror = rej; r.readAsDataURL(b); });

/**
 * All stickers in one printable A4 PDF: 4 per page (2 × 2), each 75 × 99.4 mm — the size of the QR holder.
 * `onProgress(done, total)` lets the screen show how far it got.
 */
export async function stickersPdf(items: StickerItem[], design: string | undefined, onProgress?: (done: number, total: number) => void): Promise<Blob> {
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const w = 75, h = 99.4, gapX = 20, gapY = 20;
  const left = (210 - (2 * w + gapX)) / 2, top = (297 - (2 * h + gapY)) / 2;
  for (let i = 0; i < items.length; i++) {
    const slot = i % 4;
    if (i > 0 && slot === 0) doc.addPage();
    const img = await blobToDataUrl(await makeStickerPng({ ...items[i], design }, "image/jpeg"));
    const x = left + (slot % 2) * (w + gapX), y = top + Math.floor(slot / 2) * (h + gapY);
    doc.addImage(img, "JPEG", x, y, w, h);
    doc.setDrawColor(200); doc.setLineDashPattern([1, 1], 0); doc.rect(x - 2, y - 2, w + 4, h + 4); // cut line
    onProgress?.(i + 1, items.length);
  }
  return doc.output("blob");
}
