#!/usr/bin/env node
// Lists every tr("…") text in src (JSON array), to keep src/i18n/ta.ts complete.
const fs = require("fs"), path = require("path");
const keys = new Map();
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).forEach((e) => {
  const p = path.join(d, e.name);
  if (e.isDirectory()) return walk(p);
  if (!/\.(tsx?|cjs)$/.test(e.name) || p.includes("i18n/ta.ts")) return;
  const src = fs.readFileSync(p, "utf8");
  const add = (lit) => { const k = JSON.parse(lit); if (/^text-[a-z]/.test(k)) return; keys.set(k, (keys.get(k) || []).concat(p.replace(/^src\//, ""))); };
  const S = '"(?:[^"\\\\]|\\\\.)*"';
  for (const m of src.matchAll(new RegExp("\\btr\\(\\s*(" + S + ")", "g"))) add(m[1]);
  // tr(cond ? "A" : "B", …)
  for (const m of src.matchAll(new RegExp("\\btr\\(\\s*[^\"()]*\\?\\s*(" + S + ")\\s*:\\s*(" + S + ")", "g"))) { add(m[1]); add(m[2]); }
  // data labels shown through tr(x.label): tours, account types, household types, roles, stock levels, statuses
  if (/tours\.ts$|household\.ts$|AuthProvider\.tsx$|StockGauge\.tsx$|Team\.tsx$|CustomerOnboarding\.tsx$|supplier\/Orders\.tsx$/.test(p)) {
    for (const m of src.matchAll(new RegExp("\\b(?:title|text|label|teamLabel|branchWord|sub)\\s*:\\s*(" + S + ")", "g"))) add(m[1]);
  }
});
walk(process.argv[2] || "src");
// Order statuses and other words shown via tr(titleCase(status)).
["Pending", "Accepted", "Preparing", "Out For Delivery", "Delivered", "Cancelled", "Rejected", "Awaiting confirmation", "Confirmed", "Unpaid",
 "Partially Paid", "Paid", "Overdue", "Received", "Failed", "Refunded", "Approved", "Active", "Suspended", "Inactive", "Waived",
 "Wedding", "Function / party", "Office event", "Religious event", "Construction work", "Other"].forEach((k) => keys.set(k, keys.get(k) || ["(data)"]));
const mode = process.argv[3];
if (mode === "missing") {
  const ta = fs.readFileSync("src/i18n/ta.ts", "utf8");
  const have = new Set([...ta.matchAll(/^\s*("(?:[^"\\]|\\.)*")\s*:/gm)].map((m) => JSON.parse(m[1])));
  console.log(JSON.stringify([...keys.keys()].filter((k) => !have.has(k)), null, 1));
} else console.log(JSON.stringify([...keys.entries()].map(([k, f]) => [k, [...new Set(f)].join(",")]), null, 0));
