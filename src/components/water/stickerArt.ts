/**
 * Waterdrop's own mascots as SVG strings (no outside artwork): a water-drop
 * character, a 20 L can buddy, a delivery person, a truck and a rain cloud.
 * Used by the printable QR stickers and the sign-in screen.
 */

const OUT = "#1e293b"; // outline

export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** Happy face: eyes, cheeks, smile. `wink` closes the right eye. */
export function face(cx: number, cy: number, s: number, o: { wink?: boolean; open?: boolean } = {}) {
  const ex = 0.32 * s, ey = 0, er = 0.1 * s;
  const leftEye = `<ellipse cx="${cx - ex}" cy="${cy + ey}" rx="${er}" ry="${er * 1.25}" fill="${OUT}"/><circle cx="${cx - ex + er * 0.35}" cy="${cy + ey - er * 0.45}" r="${er * 0.38}" fill="#fff"/>`;
  const rightEye = o.wink
    ? `<path d="M${cx + ex - er * 1.1} ${cy + ey} q${er * 1.1} ${-er * 1.2} ${er * 2.2} 0" stroke="${OUT}" stroke-width="${s * 0.05}" fill="none" stroke-linecap="round"/>`
    : `<ellipse cx="${cx + ex}" cy="${cy + ey}" rx="${er}" ry="${er * 1.25}" fill="${OUT}"/><circle cx="${cx + ex + er * 0.35}" cy="${cy + ey - er * 0.45}" r="${er * 0.38}" fill="#fff"/>`;
  const cheeks = `<ellipse cx="${cx - ex * 1.45}" cy="${cy + s * 0.2}" rx="${s * 0.11}" ry="${s * 0.065}" fill="#fb7185" opacity=".55"/><ellipse cx="${cx + ex * 1.45}" cy="${cy + s * 0.2}" rx="${s * 0.11}" ry="${s * 0.065}" fill="#fb7185" opacity=".55"/>`;
  const mouth = o.open
    ? `<path d="M${cx - s * 0.16} ${cy + s * 0.2} q${s * 0.16} ${s * 0.24} ${s * 0.32} 0 z" fill="#9f1239" stroke="${OUT}" stroke-width="${s * 0.035}" stroke-linejoin="round"/><path d="M${cx - s * 0.08} ${cy + s * 0.3} q${s * 0.08} ${-s * 0.06} ${s * 0.16} 0" fill="#fb7185"/>`
    : `<path d="M${cx - s * 0.15} ${cy + s * 0.2} q${s * 0.15} ${s * 0.16} ${s * 0.3} 0" stroke="${OUT}" stroke-width="${s * 0.045}" fill="none" stroke-linecap="round"/>`;
  return leftEye + rightEye + cheeks + mouth;
}

/** Water-drop mascot. (cx, cy) = centre of the round body; s = body radius. */
export function dropMascot(cx: number, cy: number, s: number, o: { color?: string; wink?: boolean; open?: boolean } = {}) {
  const c1 = o.color ?? "#38bdf8", id = `dg${Math.round(cx)}${Math.round(cy)}`;
  const top = cy - s * 2.05;
  const d = `M${cx} ${top} C${cx + s * 0.25} ${cy - s * 1.35} ${cx + s} ${cy - s * 0.75} ${cx + s} ${cy} A${s} ${s} 0 1 1 ${cx - s} ${cy} C${cx - s} ${cy - s * 0.75} ${cx - s * 0.25} ${cy - s * 1.35} ${cx} ${top} Z`;
  return `<defs><linearGradient id="${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="#0b5cad"/></linearGradient></defs>
  <path d="${d}" fill="url(#${id})" stroke="${OUT}" stroke-width="${s * 0.06}" stroke-linejoin="round"/>
  <ellipse cx="${cx - s * 0.5}" cy="${cy - s * 0.65}" rx="${s * 0.14}" ry="${s * 0.3}" fill="#fff" opacity=".55" transform="rotate(28 ${cx - s * 0.5} ${cy - s * 0.65})"/>
  ${face(cx, cy + s * 0.05, s, o)}`;
}

/** A round "paw/hand" gripping the card edge. */
export function hand(x: number, y: number, r: number, color = "#38bdf8") {
  return `<g><ellipse cx="${x}" cy="${y}" rx="${r}" ry="${r * 0.86}" fill="${color}" stroke="${OUT}" stroke-width="${r * 0.14}"/>
  <path d="M${x - r * 0.35} ${y + r * 0.15} v${r * 0.45} M${x + r * 0.05} ${y + r * 0.2} v${r * 0.45} M${x + r * 0.42} ${y + r * 0.1} v${r * 0.4}" stroke="${OUT}" stroke-width="${r * 0.1}" stroke-linecap="round" opacity=".55"/></g>`;
}

/** 20 L water can buddy. (cx, cy) = can centre, w = can width. */
export function canBuddy(cx: number, cy: number, w: number) {
  const h = w * 1.2, x = cx - w / 2, y = cy - h / 2;
  return `<rect x="${cx - w * 0.17}" y="${y - w * 0.2}" width="${w * 0.34}" height="${w * 0.24}" rx="${w * 0.05}" fill="#0b5cad" stroke="${OUT}" stroke-width="${w * 0.03}"/>
  <path d="M${x + w * 0.12} ${y + w * 0.06} Q${cx} ${y - w * 0.12} ${x + w * 0.88} ${y + w * 0.06} L${x + w} ${y + w * 0.3} V${y + h - w * 0.12} Q${x + w} ${y + h} ${x + w * 0.85} ${y + h} H${x + w * 0.15} Q${x} ${y + h} ${x} ${y + h - w * 0.12} V${y + w * 0.3} Z" fill="#bae6fd" stroke="${OUT}" stroke-width="${w * 0.03}" stroke-linejoin="round"/>
  <path d="M${x + w * 0.04} ${y + h * 0.45} H${x + w * 0.96}" stroke="#7dd3fc" stroke-width="${w * 0.04}"/>
  <rect x="${x + w * 0.04}" y="${y + h * 0.48}" width="${w * 0.92}" height="${h * 0.48}" rx="${w * 0.08}" fill="#38bdf8" opacity=".6"/>
  <ellipse cx="${x + w * 0.2}" cy="${y + h * 0.35}" rx="${w * 0.05}" ry="${h * 0.14}" fill="#fff" opacity=".7"/>
  ${face(cx, y + h * 0.36, w * 0.55, { open: true })}`;
}

/** Delivery person peeking: cap with drop badge. (cx, cy) = face centre, s = head radius. */
export function deliveryPerson(cx: number, cy: number, s: number) {
  return `<path d="M${cx - s * 1.5} ${cy + s * 2.3} Q${cx - s * 1.45} ${cy + s * 1.05} ${cx} ${cy + s * 1.05} Q${cx + s * 1.45} ${cy + s * 1.05} ${cx + s * 1.5} ${cy + s * 2.3} Z" fill="#0b6bcb" stroke="${OUT}" stroke-width="${s * 0.06}"/>
  <circle cx="${cx}" cy="${cy}" r="${s}" fill="#f4c7a1" stroke="${OUT}" stroke-width="${s * 0.06}"/>
  <path d="M${cx - s * 1.02} ${cy - s * 0.15} Q${cx - s} ${cy - s * 1.25} ${cx} ${cy - s * 1.2} Q${cx + s} ${cy - s * 1.25} ${cx + s * 1.02} ${cy - s * 0.15} Z" fill="#0b6bcb" stroke="${OUT}" stroke-width="${s * 0.06}"/>
  <path d="M${cx - s * 0.2} ${cy - s * 0.2} H${cx + s * 1.55} Q${cx + s * 1.6} ${cy - s * 0.02} ${cx + s * 1.2} ${cy} H${cx - s * 0.2} Z" fill="#08345f" stroke="${OUT}" stroke-width="${s * 0.05}"/>
  <path d="M${cx} ${cy - s * 0.95} c${s * 0.1} ${s * 0.15} ${s * 0.22} ${s * 0.3} ${s * 0.22} ${s * 0.42} a${s * 0.22} ${s * 0.22} 0 1 1 ${-s * 0.44} 0 c0 ${-s * 0.12} ${s * 0.12} ${-s * 0.27} ${s * 0.22} ${-s * 0.42}z" fill="#7dd3fc"/>
  ${face(cx, cy + s * 0.22, s * 0.85, { open: true })}`;
}

/** Delivery truck carrying cans. (x, y) = bottom-left of wheels line, w = truck width. */
export function truck(x: number, y: number, w: number) {
  const h = w * 0.42;
  const wheel = (cx: number) => `<circle cx="${cx}" cy="${y}" r="${w * 0.075}" fill="${OUT}"/><circle cx="${cx}" cy="${y}" r="${w * 0.035}" fill="#cbd5e1"/>`;
  return `<rect x="${x}" y="${y - h}" width="${w * 0.66}" height="${h * 0.85}" rx="${w * 0.03}" fill="#0b6bcb" stroke="${OUT}" stroke-width="${w * 0.012}"/>
  <path d="M${x + w * 0.66} ${y - h * 0.62} H${x + w * 0.86} L${x + w} ${y - h * 0.32} V${y - h * 0.15} H${x + w * 0.66} Z" fill="#38bdf8" stroke="${OUT}" stroke-width="${w * 0.012}" stroke-linejoin="round"/>
  <path d="M${x + w * 0.7} ${y - h * 0.55} H${x + w * 0.84} L${x + w * 0.93} ${y - h * 0.35} H${x + w * 0.7} Z" fill="#e0f2fe"/>
  ${[0.12, 0.3, 0.48].map((f) => `<rect x="${x + w * (f - 0.06)}" y="${y - h * 0.82}" width="${w * 0.12}" height="${h * 0.5}" rx="${w * 0.025}" fill="#bae6fd" stroke="${OUT}" stroke-width="${w * 0.008}"/>`).join("")}
  ${wheel(x + w * 0.18)}${wheel(x + w * 0.78)}`;
}

/** Cute rain cloud. (cx, cy) = centre, w = width. */
export function cloud(cx: number, cy: number, w: number) {
  const r = w * 0.2;
  return `<path d="M${cx - w * 0.42} ${cy + r * 0.8} a${r} ${r} 0 0 1 ${r * 0.2} ${-r * 1.75} a${r * 1.3} ${r * 1.3} 0 0 1 ${w * 0.42} ${-r * 0.55} a${r * 1.05} ${r * 1.05} 0 0 1 ${w * 0.38} ${r * 0.6} a${r * 0.9} ${r * 0.9} 0 0 1 ${-r * 0.1} ${r * 1.7} Z" fill="#fff" stroke="${OUT}" stroke-width="${w * 0.018}" stroke-linejoin="round"/>
  ${face(cx, cy, w * 0.28)}`;
}

/** A small plain drop (for rain, decoration). */
export function smallDrop(cx: number, cy: number, s: number, color = "#38bdf8") {
  return `<path d="M${cx} ${cy - s * 1.6} C${cx + s * 0.3} ${cy - s} ${cx + s} ${cy - s * 0.5} ${cx + s} ${cy} A${s} ${s} 0 1 1 ${cx - s} ${cy} C${cx - s} ${cy - s * 0.5} ${cx - s * 0.3} ${cy - s} ${cx} ${cy - s * 1.6} Z" fill="${color}"/>`;
}

export const heart = (x: number, y: number, s: number, color = "#fb7185") =>
  `<path d="M${x} ${y + s * 0.35} C${x - s * 1.1} ${y - s * 0.4} ${x - s * 0.45} ${y - s * 1.1} ${x} ${y - s * 0.45} C${x + s * 0.45} ${y - s * 1.1} ${x + s * 1.1} ${y - s * 0.4} ${x} ${y + s * 0.35} Z" fill="${color}"/>`;

export const star = (x: number, y: number, s: number, color = "#f59e0b") => {
  const p = Array.from({ length: 10 }, (_, i) => {
    const a = (Math.PI / 5) * i - Math.PI / 2, r = i % 2 ? s * 0.45 : s;
    return `${(x + r * Math.cos(a)).toFixed(1)},${(y + r * Math.sin(a)).toFixed(1)}`;
  }).join(" ");
  return `<polygon points="${p}" fill="${color}"/>`;
};

export const sparkle = (x: number, y: number, s: number, color = "#fff") =>
  `<path d="M${x} ${y - s} Q${x + s * 0.15} ${y - s * 0.15} ${x + s} ${y} Q${x + s * 0.15} ${y + s * 0.15} ${x} ${y + s} Q${x - s * 0.15} ${y + s * 0.15} ${x - s} ${y} Q${x - s * 0.15} ${y - s * 0.15} ${x} ${y - s} Z" fill="${color}"/>`;
