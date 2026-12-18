import { X } from "lucide-react";
import * as React from "react";
import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { tr } from "@/i18n";
import { setOverlay, whenOff } from "@/lib/overlayBus";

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
  const [closing, setClosing] = React.useState(false);
  const cardRef = React.useRef<HTMLDivElement>(null);
  const [cardH, setCardH] = React.useState(0);
  React.useLayoutEffect(() => { if (cardRef.current) setCardH(cardRef.current.offsetHeight); }, [i, list]);
  const [rect, setRect] = React.useState<Rect | null>(null);

  React.useEffect(() => {
    if (seen(id) || !toursAllowed()) return;
    let cancelWait = () => {};
    const t = window.setTimeout(() => {
      // Never on top of the permissions screen or the update dialog: start once they are closed.
      cancelWait = whenOff(["gate", "update"], () => {
        // Only the steps whose thing is on screen for this person (e.g. "your places" needs 2+ places).
        const shown = steps.filter((s) => !s.target || findTarget(s.target));
        if (!shown.length) return;
        setOverlay("tour", true);
        setList(shown);
        setI(0);
      });
    }, delay);
    return () => { window.clearTimeout(t); cancelWait(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, delay]);

  const step = i == null ? null : list[i];
  const running = i != null;
  // Leaving the page mid-guide must not keep the permissions screen waiting.
  React.useEffect(() => { if (running) return () => setOverlay("tour", false); }, [running]);

  React.useLayoutEffect(() => {
    if (!step) return;
    const el = findTarget(step.target);
    if (!el) { setRect(null); return; }
    // Tall sections: bring their top just under the header; small ones: centre them.
    const tall = el.getBoundingClientRect().height > window.innerHeight * 0.45;
    if (tall) window.scrollTo({ top: window.scrollY + el.getBoundingClientRect().top - 84, behavior: "smooth" });
    else el.scrollIntoView({ block: "center", behavior: "smooth" });
    let raf = 0;
    const measure = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const r = el.getBoundingClientRect();
        setRect({ top: r.top, left: r.left, width: r.width, height: r.height });
      });
    };
    measure();
    const t = window.setTimeout(measure, 500);
    window.addEventListener("resize", measure);
    window.addEventListener("scroll", measure, true);
    return () => { cancelAnimationFrame(raf); window.clearTimeout(t); window.removeEventListener("resize", measure); window.removeEventListener("scroll", measure, true); };
  }, [step]);

  if (!step || i == null) return null;
  const finish = () => {
    markSeen(id);
    setOverlay("tour", false);
    setClosing(true);
    window.setTimeout(() => { setI(null); setClosing(false); }, 260);
  };
  const last = i === list.length - 1;
  const pad = 8;
  const vh = window.innerHeight;
  const vw = window.innerWidth;
  const CARD = cardH || 190;
  const GAP = 14;
  // Highlight only the part of the element that is on screen. With nothing to show, the
  // spotlight shrinks to a point in the middle, so moving between steps stays one smooth motion.
  const hl = rect
    ? { top: Math.max(rect.top - pad, 8), bottom: Math.min(rect.top + rect.height + pad, vh - 8), left: rect.left - pad, width: rect.width + pad * 2 }
    : { top: vh / 2, bottom: vh / 2, left: vw / 2, width: 0 };
  let cardTop: number;
  if (!rect) cardTop = vh / 2 - CARD / 2;
  else if (hl.bottom + GAP + CARD <= vh - 12) cardTop = hl.bottom + GAP;
  else if (hl.top - GAP - CARD >= 12) cardTop = hl.top - GAP - CARD;
  else cardTop = vh - CARD - 20; // tall section: card sits over its lower part

  return createPortal(
    <div className={cn("wd-tour fixed inset-0 z-[60]", closing ? "wd-tour-out" : "wd-tour-in")} role="dialog" aria-modal="true" aria-label={`Guide: ${tr(step.title)}`}>
      <div className={cn("wd-tour-spot pointer-events-none absolute rounded-2xl", rect && "wd-tour-glow")}
        style={{ top: hl.top, left: hl.left, width: hl.width, height: Math.max(hl.bottom - hl.top, 0), boxShadow: "0 0 0 9999px rgba(15,23,42,0.6)" }} />
      <div ref={cardRef} className="wd-tour-card absolute inset-x-4 mx-auto max-w-sm rounded-2xl bg-card p-4 shadow-2xl" style={{ top: Math.max(12, cardTop) }}>
        <div key={i} className="wd-tour-step">
          <div className="flex items-start justify-between gap-3">
            <p className="font-semibold">{tr(step.title)}</p>
            <button type="button" className="-m-1 rounded p-1 text-muted-foreground hover:bg-secondary" aria-label={tr("Skip guide")} onClick={finish}><X className="h-4 w-4" /></button>
          </div>
          <p className="mt-1 text-sm text-muted-foreground">{tr(step.text)}</p>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="flex flex-1 gap-1" aria-label={`${i + 1} of ${list.length}`}>
            {list.map((_, k) => <span key={k} className={cn("h-1.5 rounded-full transition-all duration-300", k === i ? "w-5 bg-primary" : "w-1.5 bg-slate-300")} />)}
          </div>
          {i > 0 && <Button size="sm" variant="ghost" onClick={() => setI(i - 1)}>{tr("Back")}</Button>}
          <Button size="sm" onClick={() => (last ? finish() : setI(i + 1))}>{last ? tr("Got it") : tr("Next")}</Button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
