import { Pointer, X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";

export interface TourStep {
  /** `data-tour` value of the element to point at; leave out for a centred card. */
  target?: string;
  title: string;
  text: string;
}

const KEY = (id: string) => `wd-tour:${id}`;
const seen = (id: string) => { try { return localStorage.getItem(KEY(id)) === "1"; } catch { return true; } };
const markSeen = (id: string) => { try { localStorage.setItem(KEY(id), "1"); } catch { /* private mode */ } };

/** Forget every page tip so each page explains itself again. */
export function resetTours() {
  try {
    Object.keys(localStorage).filter((k) => k.startsWith("wd-tour:")).forEach((k) => localStorage.removeItem(k));
  } catch { /* ignore */ }
}

/** Automated browsers (tests) skip tips unless asked for with localStorage wd-tour-force=1. */
function toursAllowed() {
  try { return !navigator.webdriver || localStorage.getItem("wd-tour-force") === "1"; } catch { return false; }
}

type Rect = { top: number; left: number; width: number; height: number };

function findTarget(name?: string): HTMLElement | null {
  if (!name) return null;
  const all = Array.from(document.querySelectorAll<HTMLElement>(`[data-tour="${name}"]`));
  return all.find((el) => el.getClientRects().length > 0) ?? null;
}

/**
 * First-visit walkthrough for a page: dims the screen, highlights one thing at a time with a
 * pointing hand and a short explanation. Shown once per page per device.
 */
export function PageTour({ id, steps, delay = 700 }: { id: string; steps: TourStep[]; delay?: number }) {
  const [i, setI] = React.useState<number | null>(null);
  const [list, setList] = React.useState<TourStep[]>([]);
  const [rect, setRect] = React.useState<Rect | null>(null);

  React.useEffect(() => {
    if (seen(id) || !toursAllowed()) return;
    const t = window.setTimeout(() => {
      // Only the steps whose thing is on screen for this person (e.g. "your places" needs 2+ places).
      const shown = steps.filter((s) => !s.target || findTarget(s.target));
      if (!shown.length) return;
      setList(shown);
      setI(0);
    }, delay);
    return () => window.clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, delay]);

  const step = i == null ? null : list[i];

  React.useLayoutEffect(() => {
    if (!step) return;
    const el = findTarget(step.target);
    if (!el) { setRect(null); return; }
    // Tall sections: bring their top just under the header; small ones: centre them.
    const tall = el.getBoundingClientRect().height > window.innerHeight * 0.45;
    if (tall) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 84, behavior: "smooth" });
    else el.scrollIntoView({ block: "center", behavior: "smooth" });
    const measure = () => {
      const r = el.getBoundingClientRect();
      setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
    };
    measure();
    const t = window.setTimeout(measure, 450);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { window.clearTimeout(t); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [step]);

  if (!step || i == null) return null;
  const finish = () => { markSeen(id); setI(null); };
  const last = i === list.length - 1;
  const pad = 6;
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const CARD = 200; // about the card's height
  const GAP = 16;
  // Highlight only the part of the element that is on screen.
  const hl = rect && {
    top: Math.max(rect.top - pad, 8),
    bottom: Math.min(rect.top + rect.height + pad, vh - 8),
    left: rect.left - pad, width: rect.width + pad * 2,
  };
  let cardTop: number;
  if (!hl) cardTop = vh / 2 - CARD / 2;
  else if (hl.bottom + GAP + CARD <= vh - 8) cardTop = hl.bottom + 16;
  else if (hl.top - 16 - CARD >= 8) cardTop = hl.top - 16 - CARD;
  else cardTop = vh - CARD - 16; // tall section: card sits over its lower part
  // The hand always points up and "taps" the highlighted thing (its middle, or near the top of a tall one).
  const handTop = hl ? Math.min((hl.bottom - hl.top) > 160 ? hl.top + 56 : (hl.top + hl.bottom) / 2 - 6, vh - 60) : null;
  const handLeft = rect ? Math.max(8, Math.min(rect.left + rect.width / 2 - 18, vw - 48)) : 0;

  return createPortal(
    <div className="fixed inset-0 z-[60]" role="dialog" aria-modal="true" aria-label={`Guide: ${step.title}`}>
      {hl ? (
        <div className="pointer-events-none absolute rounded-xl ring-2 ring-white transition-all duration-300"
          style={{ top: hl.top, left: hl.left, width: hl.width, height: Math.max(hl.bottom - hl.top, 24), boxShadow: "0 0 0 9999px rgba(15,23,42,0.62)" }} />
      ) : <div className="absolute inset-0 bg-slate-900/60" />}
      {handTop != null && (
        <Pointer aria-hidden className="wd-tour-hand pointer-events-none absolute h-9 w-9 fill-white text-primary drop-shadow-lg"
          style={{ top: handTop, left: handLeft }} />
      )}
      <div className="absolute inset-x-4 mx-auto max-w-sm rounded-2xl bg-card p-4 shadow-2xl" style={{ top: Math.max(8, cardTop) }}>
        <div className="flex items-start justify-between gap-3">
          <p className="font-semibold">{step.title}</p>
          <button type="button" className="-m-1 rounded p-1 text-muted-foreground hover:bg-secondary" aria-label="Skip guide" onClick={finish}><X className="h-4 w-4" /></button>
        </div>
        <p className="mt-1 text-sm text-muted-foreground">{step.text}</p>
        <div className="mt-3 flex items-center gap-2">
          <span className="flex-1 text-xs text-muted-foreground">{i + 1} of {list.length}</span>
          {i > 0 && <Button size="sm" variant="ghost" onClick={() => setI(i - 1)}>Back</Button>}
          <Button size="sm" onClick={() => (last ? finish() : setI(i + 1))}>{last ? "Got it" : "Next"}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
