import * as React from "react";
/**
 * Tiny shared state so the first-run screens don't pile up:
 * the page guide (tour) runs first, the permissions screen waits until it is done.
 */
type State = { tour: boolean; gate: boolean; update: boolean };
const state: State = { tour: false, gate: false, update: false };
const subs = new Set<() => void>();

export function setOverlay(key: keyof State, on: boolean) {
  if (state[key] === on) return;
  state[key] = on;
  subs.forEach((f) => f());
}
export const overlayOn = (key: keyof State) => state[key];

/** Calls `fn` once every key is off (right away if they already are). Returns a cancel function. */
export function whenOff(key: keyof State | (keyof State)[], fn: () => void): () => void {
  const keys = Array.isArray(key) ? key : [key];
  const off = () => keys.every((k) => !state[k]);
  if (off()) { fn(); return () => {}; }
  const check = () => { if (off()) { subs.delete(check); fn(); } };
  subs.add(check);
  return () => subs.delete(check);
}

/**
 * For small pop-ups (bill ready, allow alerts): true once no guide and no permissions screen
 * has been on screen for `settleMs`, so they never pile on top of the first-run screens.
 */
export function useOverlaysFree(settleMs = 2200): boolean {
  const [free, setFree] = React.useState(false);
  React.useEffect(() => {
    let t = 0;
    const update = () => {
      window.clearTimeout(t);
      setFree(false);
      if (!state.tour && !state.gate && !state.update) t = window.setTimeout(() => { if (!state.tour && !state.gate && !state.update) setFree(true); }, settleMs);
    };
    subs.add(update);
    update();
    return () => { subs.delete(update); window.clearTimeout(t); };
  }, [settleMs]);
  return free;
}
