import { canBuddy, cloud, deliveryPerson, dropMascot, esc, hand, heart, smallDrop, sparkle, star, truck } from "./stickerArt";

/** Printable QR sticker: 800 × 1060 px (prints at 75 × 99.5 mm, fits the 3D-printed holder). */
export const STICKER_W = 800;
export const STICKER_H = 1060;

export interface StickerInput { qr: { viewBox: string; inner: string }; name: string; line?: string }
export interface StickerDesign { id: string; label: string; svg: (i: StickerInput) => string }

const FONT = "'Segoe UI', Roboto, 'Noto Sans', 'Noto Sans Tamil', Arial, sans-serif";
const OUT = "#1e293b";

const short = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const text = (x: number, y: number, s: string, size: number, color: string, weight = 800, extra = "") =>
  `<text x="${x}" y="${y}" font-family="${FONT}" font-size="${size}" font-weight="${weight}" fill="${color}" text-anchor="middle" ${extra}>${esc(s)}</text>`;
const qrAt = (i: StickerInput, x: number, y: number, size: number) =>
  `<svg x="${x}" y="${y}" width="${size}" height="${size}" viewBox="${i.qr.viewBox}" shape-rendering="crispEdges">${i.qr.inner}</svg>`;

/** White rounded card with the title, QR, a row of drops and the customer's name. */
function card(i: StickerInput, o: { x: number; y: number; w: number; h?: number; accent: string; title?: string; stroke?: string; qr?: number; deco?: "drops" | "stars" | "hearts" }) {
  const qr = o.qr ?? 380, cx = o.x + o.w / 2;
  const h = o.h ?? 112 + qr + 178;
  const name = short(i.name, 24), line = i.line ? short(i.line, 38) : "";
  const deco = o.deco ?? "drops";
  const decoRow = [-2, -1, 0, 1, 2].map((k) => {
    const x = cx + k * 52, y = o.y + 112 + qr + 30;
    return deco === "stars" ? star(x, y, 17, o.accent) : deco === "hearts" ? heart(x, y + 6, 17, o.accent) : smallDrop(x, y + 6, 12, o.accent);
  }).join("");
  return `<rect x="${o.x}" y="${o.y}" width="${o.w}" height="${h}" rx="48" fill="#fff" stroke="${o.stroke ?? OUT}" stroke-width="7"/>
  ${text(cx, o.y + 82, o.title ?? "SCAN AFTER REFILL", 46, o.accent, 900, 'letter-spacing="1"')}
  ${qrAt(i, cx - qr / 2, o.y + 112, qr)}
  ${decoRow}
  ${text(cx, o.y + 112 + qr + 98, name, name.length > 18 ? 36 : 42, "#0f172a", 800)}
  ${line ? text(cx, o.y + 112 + qr + 140, line, 26, "#475569", 500) : ""}`;
}

const bg = (fill: string) => `<rect width="${STICKER_W}" height="${STICKER_H}" fill="${fill}"/>`;
const bubbles = (color = "#fff", op = 0.6) =>
  [[70, 140, 16], [720, 210, 12], [60, 620, 10], [745, 560, 18], [95, 900, 12], [715, 930, 10]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="${color}" stroke-width="4" opacity="${op}"/>`).join("");
const footer = (color: string, s = "Thank you! · Waterdrop") => text(400, 1022, s, 38, color, 900);
const wrap = (inner: string) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${STICKER_W}" height="${STICKER_H}" viewBox="0 0 ${STICKER_W} ${STICKER_H}">${inner}</svg>`;

export const STICKER_DESIGNS: StickerDesign[] = [
  {
    id: "drop-peek", label: "Droppy peeking",
    svg: (i) => wrap(`${bg("#e0f2fe")}${bubbles("#38bdf8", 0.5)}
      ${dropMascot(400, 250, 105, { wink: true, open: true })}
      ${card(i, { x: 95, y: 300, w: 610, accent: "#0b6bcb" })}
      ${hand(305, 302, 34)}${hand(495, 302, 34)}
      ${sparkle(150, 210, 18, "#38bdf8")}${sparkle(660, 160, 14, "#38bdf8")}${footer("#0b6bcb")}`),
  },
  {
    id: "drop-hug", label: "Droppy hugging",
    svg: (i) => wrap(`${bg("#f1f5f9")}
      ${dropMascot(400, 180, 88, { open: true })}
      ${card(i, { x: 110, y: 255, w: 580, accent: "#ea580c", title: "SCAN TO CONFIRM", deco: "stars" })}
      ${hand(112, 520, 42)}${hand(688, 870, 42)}
      ${text(400, 1022, "THANK YOU!", 54, "#ea580c", 900)}`),
  },
  {
    id: "can-buddy", label: "Can buddy",
    svg: (i) => wrap(`${bg("#ecfeff")}${bubbles("#06b6d4", 0.45)}
      ${canBuddy(400, 215, 190)}
      ${card(i, { x: 95, y: 300, w: 610, accent: "#0e7490", title: "SCAN AFTER REFILL" })}
      ${hand(290, 304, 32, "#bae6fd")}${hand(510, 304, 32, "#bae6fd")}
      ${footer("#0e7490", "Fresh water, every time")}`),
  },
  {
    id: "drop-family", label: "Drop family",
    svg: (i) => wrap(`${bg("#fff1f2")}
      ${dropMascot(320, 245, 95, { open: true })}${dropMascot(520, 268, 62, { color: "#7dd3fc", wink: true })}
      ${heart(140, 160, 30)}${heart(690, 140, 22)}${heart(665, 230, 14, "#f9a8d4")}
      ${card(i, { x: 95, y: 300, w: 610, accent: "#db2777", title: "SCAN AFTER REFILL", deco: "hearts" })}
      ${hand(240, 302, 30)}${hand(395, 302, 30)}${hand(480, 304, 22, "#7dd3fc")}${hand(565, 304, 22, "#7dd3fc")}
      ${footer("#db2777", "Thank you for choosing us ♥")}`),
  },
  {
    id: "delivery", label: "Delivery hero",
    svg: (i) => wrap(`${bg("#eff6ff")}
      ${deliveryPerson(400, 175, 92)}
      ${card(i, { x: 95, y: 300, w: 610, accent: "#1d4ed8", title: "SCAN AFTER DELIVERY" })}
      ${hand(300, 302, 32, "#f4c7a1")}${hand(500, 302, 32, "#f4c7a1")}
      ${sparkle(140, 150, 16, "#60a5fa")}${sparkle(670, 120, 20, "#60a5fa")}${footer("#1d4ed8")}`),
  },
  {
    id: "truck", label: "Delivery truck",
    svg: (i) => wrap(`${bg("#f0f9ff")}
      <path d="M0 1010 H800" stroke="#94a3b8" stroke-width="6" stroke-dasharray="40 26"/>
      ${card(i, { x: 95, y: 60, w: 610, accent: "#0b6bcb", title: "SCAN AFTER REFILL" })}
      ${truck(150, 985, 500)}
      ${smallDrop(80, 860, 16)}${smallDrop(725, 820, 12)}`),
  },
  {
    id: "rain-cloud", label: "Happy cloud",
    svg: (i) => wrap(`${bg("#e0f2fe")}
      ${cloud(400, 165, 360)}
      ${[[290, 262], [350, 282], [410, 262], [470, 282], [530, 262]].map(([x, y]) => smallDrop(x, y, 9)).join("")}
      ${card(i, { x: 95, y: 300, w: 610, accent: "#0369a1", title: "SCAN AFTER REFILL" })}
      ${footer("#0369a1", "Clean water, happy home")}`),
  },
  {
    id: "waves", label: "Ocean waves",
    svg: (i) => wrap(`${bg("#f8fafc")}
      <path d="M0 905 Q100 860 200 905 T400 905 T600 905 T800 905 V1060 H0 Z" fill="#38bdf8"/>
      <path d="M0 950 Q100 910 200 950 T400 950 T600 950 T800 950 V1060 H0 Z" fill="#0b6bcb"/>
      ${card(i, { x: 95, y: 150, w: 610, accent: "#0b6bcb", title: "SCAN AFTER REFILL" })}
      ${dropMascot(640, 118, 46, { wink: true })}
      ${text(400, 1022, "Thank you! · Waterdrop", 38, "#fff", 900)}`),
  },
  {
    id: "kolam", label: "Tamil kolam",
    svg: (i) => wrap(`${bg("#fffbeb")}
      ${Array.from({ length: 15 }, (_, k) => `<circle cx="${50 + k * 50}" cy="40" r="6" fill="#ea580c"/><circle cx="${50 + k * 50}" cy="1020" r="6" fill="#ea580c"/>`).join("")}
      ${Array.from({ length: 19 }, (_, k) => `<circle cx="30" cy="${80 + k * 50}" r="6" fill="#ea580c"/><circle cx="770" cy="${80 + k * 50}" r="6" fill="#ea580c"/>`).join("")}
      <path d="M60 65 H740 M60 995 H740" stroke="#f59e0b" stroke-width="5" stroke-dasharray="14 10"/>
      ${text(400, 145, "ஸ்கேன் செய்யுங்கள்", 50, "#b45309", 800)}
      ${card(i, { x: 95, y: 190, w: 610, accent: "#0b6bcb", title: "SCAN AFTER REFILL", stroke: "#b45309" })}
      ${dropMascot(95, 905, 44, { open: true })}${dropMascot(705, 905, 44, { wink: true })}
      ${text(400, 960, "நன்றி! · Thank you", 36, "#b45309", 800)}`),
  },
  {
    id: "classic", label: "Classic blue",
    svg: (i) => wrap(`<defs><linearGradient id="cb" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b6bcb"/><stop offset="1" stop-color="#38bdf8"/></linearGradient></defs>
      <rect width="800" height="1060" fill="url(#cb)"/>
      ${smallDrop(400, 120, 34, "#fff")}
      ${text(400, 210, "Waterdrop", 58, "#fff", 900)}
      ${card(i, { x: 80, y: 250, w: 640, accent: "#0b6bcb", title: "SCAN AFTER REFILL", stroke: "#fff" })}
      ${text(400, 1015, "Never run out of water", 34, "#fff", 700)}`),
  },
];

export const DEFAULT_STICKER = "drop-peek";
