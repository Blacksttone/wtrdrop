#!/usr/bin/env node
// Wraps visible English UI text in tr("…") so it can be translated (src/i18n/ta.ts).
//   node scripts/i18n-wrap.cjs <files…>
// Handles: JSX text, string props (title/label/placeholder/aria-label/description/hint/alt/text),
// toast.*("…"), confirm("…"), new Error("…"), and `success: "…"` options. Already-wrapped text is left alone.
const ts = require("typescript");
const fs = require("fs");
const PROPS = new Set(["title", "label", "placeholder", "aria-label", "description", "hint", "alt", "text", "subtitle", "value"]);
const isWords = (s) => /[A-Za-z]{2,}/.test(s) && !/^[\w.-]+\.(png|jpg|svg)$/.test(s) && !/^(https?:|\/|#|[a-z]+[-_][a-z-_]+$)/.test(s.trim());
const lit = (s) => `tr(${JSON.stringify(s)})`;
let total = 0;
for (const file of process.argv.slice(2)) {
  const src = fs.readFileSync(file, "utf8");
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const edits = [];
  const visit = (n) => {
    if (ts.isJsxText(n)) {
      const raw = src.slice(n.pos, n.end);
      const core = raw.replace(/\s+/g, " ").trim();
      if (core && isWords(core) && !/[{}<>]/.test(core)) {
        const lead = raw.match(/^\s*/)[0], trail = raw.match(/\s*$/)[0];
        const keepLead = lead.includes("\n") ? lead : lead ? "{\" \"}" : "";
        const keepTrail = trail.includes("\n") ? trail : trail ? "{\" \"}" : "";
        const text = core.replace(/&apos;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
        edits.push([n.pos, n.end, `${keepLead}{${lit(text)}}${keepTrail}`]);
      }
    } else if (ts.isJsxAttribute(n) && n.initializer && ts.isStringLiteral(n.initializer)) {
      const name = n.name.getText(sf);
      if (PROPS.has(name) && isWords(n.initializer.text) && name !== "value") {
        edits.push([n.initializer.getStart(sf), n.initializer.end, `{${lit(n.initializer.text)}}`]);
      }
    } else if (ts.isCallExpression(n) && n.arguments.length && ts.isStringLiteral(n.arguments[0])) {
      const callee = n.expression.getText(sf);
      if (/^(toast(\.\w+)?|confirm|window\.confirm)$/.test(callee) && isWords(n.arguments[0].text)) {
        const a = n.arguments[0]; edits.push([a.getStart(sf), a.end, lit(a.text)]);
      }
    } else if (ts.isStringLiteral(n) && isWords(n.text) && n.text.includes(" ") || (ts.isStringLiteral(n) && /^[A-Z][a-z]+$/.test(n.text))) {
      // A string shown directly in JSX: {"…"}, {x ? "…" : "…"}, {x && "…"}, {x ?? "…"}
      let p = n.parent;
      while (p && (ts.isConditionalExpression(p) || ts.isParenthesizedExpression(p) || (ts.isBinaryExpression(p) && ["&&", "||", "??"].includes(p.operatorToken.getText(sf))))) p = p.parent;
      if (p && ts.isJsxExpression(p) && !(p.parent && ts.isJsxAttribute(p.parent) && !PROPS.has(p.parent.name.getText(sf)))) {
        edits.push([n.getStart(sf), n.end, lit(n.text)]);
      }
    } else if (ts.isNewExpression(n) && n.expression.getText(sf) === "Error" && n.arguments?.length && ts.isStringLiteral(n.arguments[0]) && isWords(n.arguments[0].text)) {
      const a = n.arguments[0]; edits.push([a.getStart(sf), a.end, lit(a.text)]);
    } else if (ts.isPropertyAssignment(n) && ["success", "title", "text", "description", "label"].includes(n.name.getText(sf)) && ts.isStringLiteral(n.initializer) && isWords(n.initializer.text)) {
      // only inside object literals passed to useAction / toasts / tours – skip type-ish keys
      const a = n.initializer; edits.push([a.getStart(sf), a.end, lit(a.text)]);
    }
    // do not descend into an existing tr(...) call
    if (ts.isCallExpression(n) && n.expression.getText(sf) === "tr") return;
    ts.forEachChild(n, visit);
  };
  visit(sf);
  if (!edits.length) continue;
  edits.sort((a, b) => b[0] - a[0]);
  let out = src;
  for (const [s, e, r] of edits) out = out.slice(0, s) + r + out.slice(e);
  if (!/from "@\/i18n"/.test(out)) {
    const lastImport = [...out.matchAll(/^import .*?;$/gms)].pop();
    const at = lastImport ? lastImport.index + lastImport[0].length + 1 : 0;
    out = out.slice(0, at) + 'import { tr } from "@/i18n";\n' + out.slice(at);
  }
  fs.writeFileSync(file, out);
  total += edits.length;
  console.log(`${file}: ${edits.length}`);
}
console.log("total", total);
