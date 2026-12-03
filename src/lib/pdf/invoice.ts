/**
 * Professional PDF invoice generated from the finalized invoice record
 * (supplier/customer snapshots are frozen at generation time, so the PDF
 * is a faithful rendering of an immutable invoice).
 */
import { isNativeApp, saveOrShareFile } from "@/lib/native";
import { groupItemsByBranch } from "@/lib/invoiceBranches";
import type { Invoice, InvoiceItem } from "@/types/db";

/* ---------- text helpers: plain ASCII / WinAnsi only (the built-in PDF fonts cannot draw other characters,
   and some phones put special spaces in dates and numbers) ---------- */
const clean = (v: unknown) => String(v ?? "")
  .replace(/[\u00a0\u2000-\u200b\u202f\u205f\u3000]/g, " ")
  .replace(/[\u2010-\u2015\u2212]/g, "-").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"')
  .replace(/\u20b9/g, "Rs.").replace(/\u2022|\u00b7/g, "-").replace(/\u2026/g, "...")
  .replace(/[^\x20-\x7e\n]/g, "");

/** Indian grouping without the phone's locale: 112000.5 -> "1,12,000.50". */
function inr(n: number) {
  const neg = n < 0; const [int, dec] = Math.abs(Math.round(Number(n) * 100) / 100).toFixed(2).split(".");
  const last3 = int.slice(-3); const rest = int.slice(0, -3);
  const grouped = (rest ? rest.replace(/\B(?=(\d{2})+(?!\d))/g, ",") + "," : "") + last3;
  return `${neg ? "-" : ""}${grouped}.${dec}`;
}
const rs = (n: number) => `Rs. ${inr(n)}`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const d = (s: string) => { const [y, m, dd] = s.slice(0, 10).split("-").map(Number); return `${String(dd).padStart(2, "0")} ${MONTHS[m - 1]} ${y}`; };

const ONES = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const TENS = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
const two = (n: number) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ""}`);
const three = (n: number) => [n >= 100 ? `${ONES[Math.floor(n / 100)]} Hundred` : "", two(n % 100)].filter(Boolean).join(" ");
/** 1120.5 -> "Rupees One Thousand One Hundred Twenty and Fifty Paise Only" (Indian system). */
export function amountInWords(amount: number) {
  const a = Math.abs(Math.round(amount * 100) / 100); let n = Math.floor(a); const paise = Math.round((a - n) * 100);
  if (n === 0 && paise === 0) return "Rupees Zero Only";
  const parts: string[] = [];
  for (const [div, name] of [[10000000, "Crore"], [100000, "Lakh"], [1000, "Thousand"]] as const) {
    const q = Math.floor(n / div);
    if (q) { parts.push(`${three(q)} ${name}`); n %= div; }
  }
  if (n) parts.push(three(n));
  return `Rupees ${parts.join(" ") || "Zero"}${paise ? ` and ${two(paise)} Paise` : ""} Only`;
}

async function imageDataUrl(url?: string | null): Promise<string | null> {
  if (!url || /\.svg(\?|$)/i.test(url)) return null;
  try {
    const res = await fetch(url, { mode: "cors" }); if (!res.ok) return null;
    const blob = await res.blob();
    return await new Promise((resolve) => { const r = new FileReader(); r.onload = () => resolve(String(r.result)); r.onerror = () => resolve(null); r.readAsDataURL(blob); });
  } catch { return null; }
}

/** UPI "scan to pay" QR as a PNG data URL. */
async function upiQr(text: string): Promise<string | null> {
  try {
    const [{ QRCodeCanvas }, { createRoot }, { flushSync }, React] = await Promise.all([import("qrcode.react"), import("react-dom/client"), import("react-dom"), import("react")]);
    const host = document.createElement("div");
    const root = createRoot(host);
    flushSync(() => root.render(React.createElement(QRCodeCanvas, { value: text, size: 240, level: "M", marginSize: 1 })));
    const url = host.querySelector("canvas")?.toDataURL("image/png") ?? null;
    root.unmount();
    return url;
  } catch { return null; }
}

type RGB = [number, number, number];
const BLUE: RGB = [11, 92, 173];
const INK: RGB = [15, 23, 42];
const MUTED: RGB = [100, 116, 139];
const LINE: RGB = [203, 213, 225];
const TINT: RGB = [239, 246, 255];

/** A proper GST-style tax invoice built from the frozen invoice record. */
export async function buildInvoicePdf(invoice: Invoice, items: InvoiceItem[]): Promise<Blob> {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 36;
  const S = invoice.supplier_snapshot, C = invoice.customer_snapshot, bi = S.billing_info ?? {};
  const gstin = clean(bi.gstin).toUpperCase();
  const taxRate = Number(invoice.tax_rate), tax = Number(invoice.tax_amount);
  const gstSplit = Boolean(gstin) && tax > 0;
  const title = gstSplit ? "TAX INVOICE" : "INVOICE";
  const outstanding = Math.max(Number(invoice.amount_due) - Number(invoice.amount_paid), 0);
  const [logo, qr] = await Promise.all([
    imageDataUrl(S.logo_url),
    bi.upi_id && outstanding > 0
      ? upiQr(`upi://pay?pa=${encodeURIComponent(clean(bi.upi_id))}&pn=${encodeURIComponent(clean(S.business_name))}&am=${outstanding.toFixed(2)}&cu=INR&tn=${encodeURIComponent(clean(invoice.invoice_number))}`)
      : Promise.resolve(null),
  ]);
  const text = (t: unknown, x: number, y: number, o?: { align?: "left" | "right" | "center"; maxWidth?: number }) => doc.text(clean(t), x, y, o);
  const font = (style: "normal" | "bold", size: number, color: RGB = INK) => { doc.setFont("helvetica", style).setFontSize(size).setTextColor(...color); };

  // ---- Header: seller on the left, title and bill facts on the right
  doc.setFillColor(...BLUE).rect(0, 0, W, 6, "F");
  let x = M;
  if (logo) { try { doc.addImage(logo, M, 24, 46, 46); x = M + 56; } catch { /* unreadable logo */ } }
  if (x === M) {
    doc.setFillColor(...BLUE).circle(M + 21, 46, 21, "F");
    doc.setFillColor(255, 255, 255).triangle(M + 21, 32, M + 13, 48, M + 29, 48, "F").circle(M + 21, 50, 8, "F");
    x = M + 52;
  }
  font("bold", 16); text(S.business_name, x, 40);
  font("normal", 8.5, MUTED);
  const addr = doc.splitTextToSize(clean(S.address), 250);
  doc.text(addr, x, 54);
  let hy = 54 + addr.length * 11;
  text([S.phone && `Ph: ${S.phone}`, S.email].filter(Boolean).join("   "), x, hy); hy += 11;
  if (gstin) { font("bold", 8.5); text(`GSTIN: ${gstin}`, x, hy); hy += 11; }

  font("bold", 18, BLUE); text(title, W - M, 40, { align: "right" });
  const facts: [string, string][] = [
    ["Invoice no.", invoice.invoice_number],
    ["Invoice date", d(invoice.invoice_date)],
    ["Billing period", `${d(invoice.billing_period_start)} to ${d(invoice.billing_period_end)}`],
    ["Due date", d(invoice.due_date)],
  ];
  facts.forEach(([k, v], i) => {
    font("normal", 8.5, MUTED); text(k, W - M - 175, 58 + i * 13);
    font("bold", 8.5); text(v, W - M, 58 + i * 13, { align: "right" });
  });
  const top = Math.max(hy, 58 + facts.length * 13) + 10;
  doc.setDrawColor(...LINE).setLineWidth(0.8).line(M, top, W - M, top);

  // ---- Bill to (left) and amount to pay (right)
  const boxY = top + 14, boxH = 92, half = (W - 2 * M - 12) / 2;
  doc.setDrawColor(...LINE).setFillColor(255, 255, 255).roundedRect(M, boxY, half, boxH, 6, 6, "S");
  font("bold", 7.5, MUTED); text("BILL TO", M + 12, boxY + 16);
  font("bold", 11); text(C.customer_name, M + 12, boxY + 31, { maxWidth: half - 24 });
  font("normal", 8.5, MUTED);
  const caddr = doc.splitTextToSize(clean([C.branch_name, C.address].filter(Boolean).join(", ")), half - 24).slice(0, 3);
  doc.text(caddr, M + 12, boxY + 44);
  let cy = boxY + 44 + caddr.length * 11;
  if (C.phone) { text(`Ph: ${C.phone}`, M + 12, cy); cy += 11; }
  if (C.gstin) { font("bold", 8.5); text(`GSTIN: ${C.gstin}`, M + 12, cy); }

  const rx = M + half + 12;
  doc.setFillColor(...TINT).roundedRect(rx, boxY, half, boxH, 6, 6, "F");
  const paid = outstanding <= 0;
  font("bold", 7.5, MUTED); text(paid ? "FULLY PAID" : "AMOUNT TO PAY", rx + 12, boxY + 16);
  font("bold", 22, paid ? [21, 128, 61] : BLUE); text(rs(paid ? Number(invoice.amount_due) : outstanding), rx + 12, boxY + 44);
  font("normal", 8.5, MUTED);
  text(paid ? "Thank you! This bill is fully paid." : `Please pay by ${d(invoice.due_date)}`, rx + 12, boxY + 60);
  text(`Cans delivered this period: ${invoice.total_quantity}`, rx + 12, boxY + 74);

  // ---- Items
  const sections = groupItemsByBranch(invoice, items);
  const hsn = (it: InvoiceItem) => (it.fee_month ? "9985" : "2201");
  let n = 0;
  autoTable(doc, {
    startY: boxY + boxH + 18,
    head: [["#", "Date", "Description", "HSN/SAC", "Qty", "Rate (Rs.)", "Amount (Rs.)"]],
    body: items.length
      ? sections.flatMap((sec) => [
          ...(sec.branch ? [[{ content: clean(`${sec.branch}  -  ${sec.items.filter((it) => !it.fee_month).reduce((t, it) => t + Number(it.quantity), 0)} cans  -  ${rs(sec.amount)}`), colSpan: 7, styles: { fontStyle: "bold" as const, fillColor: [241, 245, 249] as RGB } }]] : []),
          ...sec.items.map((it) => [String(++n), d(it.item_date), clean(it.shortDescription), hsn(it), String(it.quantity), inr(Number(it.unit_price)), inr(Number(it.amount))]),
        ])
      : [["", "", "No confirmed deliveries in this period", "", "0", "", inr(0)]],
    theme: "grid",
    headStyles: { fillColor: BLUE, textColor: 255, fontSize: 8, fontStyle: "bold", halign: "center" },
    styles: { fontSize: 8, cellPadding: 4, textColor: INK, lineColor: LINE, lineWidth: 0.5, overflow: "linebreak" },
    columnStyles: {
      0: { cellWidth: 20, halign: "center" }, 1: { cellWidth: 58 }, 2: { cellWidth: "auto" }, 3: { cellWidth: 46, halign: "center" },
      4: { cellWidth: 32, halign: "right" }, 5: { cellWidth: 56, halign: "right" }, 6: { cellWidth: 68, halign: "right" },
    },
    margin: { left: M, right: M, bottom: 70 },
  });

  // ---- Totals (right) and amount in words + payment (left)
  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 14;
  if (y > H - 260) { doc.addPage(); y = M + 10; }
  const sub = Number(invoice.subtotal);
  const rows: [string, number, ("bold" | "total")?][] = [
    [tax > 0 ? "Taxable value" : "Water & products", sub],
    ...(gstSplit
      ? [[`CGST @ ${(taxRate / 2).toFixed(2)}%`, Math.round((tax / 2) * 100) / 100], [`SGST @ ${(taxRate / 2).toFixed(2)}%`, tax - Math.round((tax / 2) * 100) / 100]] as [string, number][]
      : tax > 0 ? [[`${S.tax_label ?? "Tax"} @ ${taxRate}%`, tax]] as [string, number][] : []),
    ...(Number(invoice.platform_fee) > 0 ? [["Waterdrop service fee", Number(invoice.platform_fee)]] as [string, number][] : []),
    ["This month's charges", Number(invoice.current_charges), "bold"],
    ...(Number(invoice.previous_balance) !== 0 ? [["Previous balance", Number(invoice.previous_balance)]] as [string, number][] : []),
    ...(Number(invoice.payments_received) > 0 ? [["Payments received", -Number(invoice.payments_received)]] as [string, number][] : []),
    ...(Number(invoice.credits) > 0 ? [["Credits / adjustments", -Number(invoice.credits)]] as [string, number][] : []),
    ["Amount due", Number(invoice.amount_due), "total"],
    ...(Number(invoice.amount_paid) > 0 ? [["Paid after the bill", -Number(invoice.amount_paid)], ["Balance to pay", outstanding, "total"]] as [string, number, "total"?][] : []),
  ];
  const tw = 230, tx = W - M - tw;
  let ty = y;
  rows.forEach(([k, v, kind]) => {
    if (kind === "total") { doc.setFillColor(...BLUE).rect(tx, ty - 11, tw, 18, "F"); font("bold", 9.5, [255, 255, 255] as RGB); }
    else font(kind === "bold" ? "bold" : "normal", 9);
    text(k, tx + 8, ty + 1); text(v < 0 ? `- ${rs(-v)}` : rs(v), W - M - 8, ty + 1, { align: "right" });
    if (!kind) { doc.setDrawColor(...LINE).setLineWidth(0.4).line(tx, ty + 6, W - M, ty + 6); }
    ty += kind === "total" ? 22 : 17;
  });

  const lw = W - 2 * M - tw - 16;
  font("bold", 7.5, MUTED); text("AMOUNT IN WORDS", M, y - 2);
  font("bold", 9); const words = doc.splitTextToSize(amountInWords(paid ? Number(invoice.amount_due) : outstanding), lw); doc.text(words, M, y + 11);
  let py = y + 14 + words.length * 11 + 10;
  const pay = [bi.upi_id && `UPI: ${bi.upi_id}`, bi.bank_name && `Bank: ${bi.bank_name}`, bi.account_number && `A/c no.: ${bi.account_number}`, bi.ifsc && `IFSC: ${bi.ifsc}`].filter(Boolean) as string[];
  if (pay.length || qr) {
    font("bold", 7.5, MUTED); text("HOW TO PAY", M, py); py += 13;
    if (qr) { doc.addImage(qr, "PNG", M, py - 6, 72, 72); font("normal", 7, MUTED); text("Scan to pay by UPI", M + 36, py + 74, { align: "center" }); }
    font("normal", 8.5); pay.forEach((p, i) => text(p, qr ? M + 84 : M, py + 4 + i * 12));
  }

  // ---- Signature, notes and page footer
  const sy = Math.max(ty, py + 90) + 18;
  if (sy < H - 80) {
    font("normal", 8.5, MUTED); text(`For ${clean(S.business_name)}`, W - M, sy, { align: "right" });
    doc.setDrawColor(...LINE).line(W - M - 150, sy + 34, W - M, sy + 34);
    text("Authorised signatory", W - M, sy + 46, { align: "right" });
  }
  const pages = doc.getNumberOfPages();
  for (let p = 1; p <= pages; p++) {
    doc.setPage(p);
    doc.setDrawColor(...LINE).setLineWidth(0.5).line(M, H - 48, W - M, H - 48);
    font("normal", 7.5, MUTED);
    text("Billed only on deliveries confirmed by the customer. This is a computer-generated invoice and needs no signature.", M, H - 36);
    text(`Made with Waterdrop  -  ${invoice.invoice_number}`, M, H - 25);
    text(`Page ${p} of ${pages}`, W - M, H - 25, { align: "right" });
  }
  return doc.output("blob");
}

export async function downloadInvoice(invoice: Invoice, items: InvoiceItem[]) {
  const blob = await buildInvoicePdf(invoice, items);
  await saveOrShareFile(blob, `${invoice.invoice_number}.pdf`, `Water bill ${invoice.invoice_number}`);
}

export async function shareInvoice(invoice: Invoice, items: InvoiceItem[]) {
  const blob = await buildInvoicePdf(invoice, items);
  if (isNativeApp) {
    await saveOrShareFile(blob, `${invoice.invoice_number}.pdf`, `Water bill ${invoice.invoice_number}`);
    return true;
  }
  const file = new File([blob], `${invoice.invoice_number}.pdf`, { type: "application/pdf" });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.canShare?.({ files: [file] })) {
    await nav.share({ files: [file], title: `Water bill ${invoice.invoice_number}`, text: `Water bill ${invoice.invoice_number}` });
    return true;
  }
  await downloadInvoice(invoice, items);
  return false;
}

/** Generic tabular report PDF. */
export async function buildReportPdf(title: string, subtitle: string, columns: string[], body: (string | number)[][]) {
  const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ unit: "pt", format: "a4", orientation: columns.length > 6 ? "landscape" : "portrait" });
  doc.setFont("helvetica", "bold").setFontSize(16).setTextColor(11, 107, 203).text(`Waterdrop - ${title}`, 40, 46);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(100, 116, 139).text(subtitle, 40, 62);
  autoTable(doc, {
    startY: 78, head: [columns], body: body.map((r) => r.map(String)),
    headStyles: { fillColor: [11, 107, 203], fontSize: 8 }, styles: { fontSize: 8, cellPadding: 4 }, margin: { left: 40, right: 40 },
  });
  await saveOrShareFile(doc.output("blob"), `${title.toLowerCase().replace(/\s+/g, "-")}.pdf`, title);
}
