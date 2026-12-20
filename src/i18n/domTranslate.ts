/**
 * Screens written before translation (many supplier pages) have English text in the markup.
 * While the app is in another language, this swaps any text that exactly matches a known
 * English UI phrase for its translation (text, placeholder, aria-label, title), and puts the
 * English back when switching to English. User-typed values (inputs) are never touched.
 */
type Dict = Record<string, string>;
const ATTRS = ["placeholder", "aria-label", "title"] as const;
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA", "INPUT", "CODE", "PRE"]);
const original = new WeakMap<Node, string>();          // text node → English
const originalAttr = new WeakMap<Element, Record<string, string>>();
let dict: Dict | null = null;
// Phrases with numbers or names ("{n} pending response", "Good day, {name}") as patterns.
let patterns: { re: RegExp; names: string[]; out: string }[] = [];
const esc = (x: string) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
function compile(d: Dict) {
  patterns = [];
  for (const [k, v] of Object.entries(d)) {
    if (!k.includes("{") || k.replace(/\{\w+\}/g, "").trim().length < 3) continue;
    const names: string[] = [];
    const src = k.split(/(\{\w+\})/).map((part) => {
      const m = part.match(/^\{(\w+)\}$/);
      if (m) { names.push(m[1]); return "(.+?)"; }
      return esc(part);
    }).join("");
    patterns.push({ re: new RegExp(`^${src}$`), names, out: v });
  }
}
function lookup(t: string): string | undefined {
  if (!dict) return undefined;
  if (dict[t] !== undefined) return dict[t];
  for (const p of patterns) {
    const m = t.match(p.re);
    if (m) return p.out.replace(/\{(\w+)\}/g, (all, n: string) => { const i = p.names.indexOf(n); return i >= 0 ? m[i + 1] : all; });
  }
  return undefined;
}
let observer: MutationObserver | null = null;

function translateText(node: Text) {
  const v = node.nodeValue ?? "";
  const t = v.trim();
  const tv = t ? lookup(t) : undefined;
  if (tv === undefined || tv === t) return;
  original.set(node, v);           // the English, to put back when switching to English
  node.nodeValue = v.replace(t, tv);
}
function translateAttrs(el: Element) {
  if (!dict) return;
  for (const a of ATTRS) {
    const v = el.getAttribute(a);
    if (!v) continue;
    const tv = lookup(v.trim());
    if (tv !== undefined && tv !== v) {
      const o = originalAttr.get(el) ?? {};
      o[a] = v; originalAttr.set(el, o);
      el.setAttribute(a, tv);
    }
  }
}
function walk(root: Node) {
  if (root.nodeType === Node.TEXT_NODE) { const p = root.parentElement; if (p && !SKIP.has(p.tagName) && !p.closest("[data-no-translate]")) translateText(root as Text); return; }
  if (root.nodeType !== Node.ELEMENT_NODE) return;
  const el = root as Element;
  if (SKIP.has(el.tagName) || el.closest("[data-no-translate]")) return;
  translateAttrs(el);
  const it = document.createTreeWalker(el, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n = it.nextNode(); n; n = it.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) { const p = n.parentElement; if (p && !SKIP.has(p.tagName) && !p.closest("[data-no-translate]")) translateText(n as Text); }
    else translateAttrs(n as Element);
  }
}
function restore(root: Element) {
  const it = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
  for (let n: Node | null = root; n; n = it.nextNode()) {
    if (n.nodeType === Node.TEXT_NODE) { const o = original.get(n); if (o !== undefined) { n.nodeValue = o; original.delete(n); } }
    else { const o = originalAttr.get(n as Element); if (o) { for (const [a, v] of Object.entries(o)) (n as Element).setAttribute(a, v); originalAttr.delete(n as Element); } }
  }
}

/** Turn the screen translation on with a dictionary, or off (English) with null. */
export function setDomDictionary(next: Dict | null) {
  if (typeof document === "undefined") return;
  observer?.disconnect(); observer = null;
  restore(document.body);
  dict = next;
  if (!dict) return;
  compile(dict);
  walk(document.body);
  observer = new MutationObserver((list) => {
    for (const m of list) {
      if (m.type === "characterData") walk(m.target);
      else if (m.type === "attributes") translateAttrs(m.target as Element);
      else m.addedNodes.forEach(walk);
    }
  });
  observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: [...ATTRS] });
}
