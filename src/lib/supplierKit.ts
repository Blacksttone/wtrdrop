/**
 * Printable supplier kit: a shop signboard (A3, 297 × 420 mm) and a vehicle sticker (600 × 200 mm).
 * Both carry the supplier's name, phone and the "join" QR, in Tamil and English.
 * Drawn on a canvas so the page's Tamil font is used, then saved as a PDF at the exact print size.
 */
import { jsPDF } from "jspdf";
import { QRCodeSVG } from "qrcode.react";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

export interface KitSupplier { business_name: string; business_code: string; phone?: string | null }
export type KitItem = "board" | "vehicle";

const BLUE = "#0b5cad", DARK = "#0b3f7a", SKY = "#e8f3ff";
const PX_PER_MM = 6; // ≈ 150 dpi
const SIZE: Record<KitItem, [number, number]> = { board: [297, 420], vehicle: [600, 200] };
const FONT = '"Noto Sans Tamil", "Inter", sans-serif';

const loadImage = (src: string) => new Promise<HTMLImageElement>((res, rej) => {
  const i = new Image(); i.crossOrigin = "anonymous"; i.onload = () => res(i); i.onerror = rej; i.src = src;
});

/** Largest font size (up to `max`) at which `text` fits in `width`. */
function fit(ctx: CanvasRenderingContext2D, text: string, width: number, max: number, weight = 700) {
  let size = max;
  for (; size > 10; size -= 2) { ctx.font = `${weight} ${size}px ${FONT}`; if (ctx.measureText(text).width <= width) break; }
  return size;
}
function line(ctx: CanvasRenderingContext2D, text: string, x: number, y: number, width: number, max: number, color: string, weight = 700, align: CanvasTextAlign = "center") {
  const size = fit(ctx, text, width, max, weight);
  ctx.fillStyle = color; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
  ctx.fillText(text, x, y);
  return size;
}
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number, fill: string) {
  ctx.beginPath(); ctx.roundRect(x, y, w, h, r); ctx.fillStyle = fill; ctx.fill();
}

async function qrImage(url: string) {
  const svg = renderToStaticMarkup(createElement(QRCodeSVG, { value: url, size: 1200, level: "M", fgColor: DARK, bgColor: "#ffffff", marginSize: 1 }));
  const full = svg.includes("xmlns=") ? svg : svg.replace("<svg", '<svg xmlns="http://www.w3.org/2000/svg"');
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(full)}`);
}

export const joinUrl = (site: string, code: string) => `${site.replace(/\/$/, "")}/join?code=${encodeURIComponent(code)}`;

/** Draws one kit item and returns the canvas. */
export async function drawKit(item: KitItem, s: KitSupplier, site: string): Promise<HTMLCanvasElement> {
  await document.fonts?.load(`700 40px "Noto Sans Tamil"`).catch(() => undefined);
  const [wmm, hmm] = SIZE[item];
  const W = wmm * PX_PER_MM, H = hmm * PX_PER_MM;
  const c = document.createElement("canvas"); c.width = W; c.height = H;
  const ctx = c.getContext("2d")!;
  const [qr, logo] = await Promise.all([qrImage(joinUrl(site, s.business_code)), loadImage("/logo-512.png").catch(() => null)]);
  const phone = (s.phone ?? "").trim();
  ctx.fillStyle = "#ffffff"; ctx.fillRect(0, 0, W, H);

  if (item === "board") {
    const m = W * 0.06;
    // Header band with the Waterdrop brand
    ctx.fillStyle = BLUE; ctx.fillRect(0, 0, W, H * 0.12);
    if (logo) ctx.drawImage(logo, m, H * 0.02, H * 0.08, H * 0.08);
    line(ctx, "Waterdrop", m + H * 0.1, H * 0.082, W * 0.6, H * 0.055, "#ffffff", 800, "left");
    // Business name and tagline
    line(ctx, s.business_name, W / 2, H * 0.21, W - 2 * m, H * 0.075, DARK, 800);
    line(ctx, "20 லிட்டர் தண்ணீர் கேன் வீட்டு டெலிவரி", W / 2, H * 0.265, W - 2 * m, H * 0.034, BLUE, 700);
    line(ctx, "20 L water can home delivery", W / 2, H * 0.305, W - 2 * m, H * 0.03, "#334155", 600);
    // QR on a light card
    const q = W * 0.56, qx = (W - q) / 2, qy = H * 0.335;
    roundRect(ctx, qx - m * 0.4, qy - m * 0.4, q + m * 0.8, q + m * 0.8, m * 0.5, SKY);
    ctx.drawImage(qr, qx, qy, q, q);
    line(ctx, "ஸ்கேன் செய்து தண்ணீர் ஆர்டர் செய்யுங்கள்", W / 2, qy + q + H * 0.052, W - 2 * m, H * 0.032, DARK, 700);
    line(ctx, "Scan to order water", W / 2, qy + q + H * 0.088, W - 2 * m, H * 0.03, "#334155", 600);
    // Phone and app line
    if (phone) {
      roundRect(ctx, m, H * 0.855, W - 2 * m, H * 0.065, H * 0.0325, BLUE);
      line(ctx, `Call / WhatsApp: ${phone}`, W / 2, H * 0.899, W - 3 * m, H * 0.036, "#ffffff", 800);
    }
    line(ctx, `Google Play-ல் "Waterdrop" ஆப் · Code ${s.business_code}`, W / 2, H * 0.965, W - 2 * m, H * 0.024, "#475569", 600);
  } else {
    const m = H * 0.08;
    // Left: QR on a light card; right: name, tagline, phone
    const q = H - 2 * m;
    roundRect(ctx, m * 0.5, m * 0.5, q + m, q + m, m * 0.6, SKY);
    ctx.drawImage(qr, m, m, q, q);
    const x = q + m * 2.4, w = W - x - m;
    ctx.fillStyle = BLUE; ctx.fillRect(x - m * 0.6, 0, m * 0.18, H);
    line(ctx, s.business_name, x, H * 0.28, w, H * 0.2, DARK, 800, "left");
    line(ctx, "20 லிட்டர் தண்ணீர் கேன் டெலிவரி · 20 L water cans", x, H * 0.44, w, H * 0.085, BLUE, 700, "left");
    if (phone) line(ctx, `Call: ${phone}`, x, H * 0.66, w, H * 0.17, "#0f172a", 800, "left");
    line(ctx, "ஸ்கேன் செய்து Waterdrop ஆப்பில் ஆர்டர் செய்யுங்கள் · Scan to order", x, H * 0.84, w - H * 0.2, H * 0.07, "#334155", 600, "left");
    if (logo) ctx.drawImage(logo, W - m - H * 0.14, H - m - H * 0.14, H * 0.14, H * 0.14);
  }
  return c;
}

/** The kit item as a PDF at its real print size. */
export async function kitPdf(item: KitItem, s: KitSupplier, site: string): Promise<Blob> {
  const [wmm, hmm] = SIZE[item];
  const c = await drawKit(item, s, site);
  const doc = new jsPDF({ unit: "mm", format: [wmm, hmm], orientation: wmm > hmm ? "landscape" : "portrait" });
  doc.addImage(c.toDataURL("image/jpeg", 0.92), "JPEG", 0, 0, wmm, hmm);
  return doc.output("blob");
}

export const kitFileName = (item: KitItem, s: KitSupplier) =>
  `${item === "board" ? "signboard" : "vehicle-sticker"}-${s.business_name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || s.business_code}.pdf`;
