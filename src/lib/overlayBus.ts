import * as React from "react";
/**
 * Tiny shared state so the first-run screens don't pile up:
 * the page guide (tour) runs first, the permissions screen waits until it is done.
 */
type State = { tour: boolean; gate: boolean; update: boolean; confirm: boolean };
const state: State = { tour: false, gate: false, update: false, confirm: false };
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
export function useOverlaysFree(settleMs = 2200, except?: keyof State): boolean {
  const [free, setFree] = React.useState(false);
  React.useEffect(() => {
    let t = 0;
    const clear = () => (Object.keys(state) as (keyof State)[]).every((k) => k === except || !state[k]);
    const update = () => {
      window.clearTimeout(t);
      setFree(false);
      if (clear()) t = window.setTimeout(() => { if (clear()) setFree(true); }, settleMs);
    };
    subs.add(update);
    update();
    return () => { subs.delete(update); window.clearTimeout(t); };
  }, [settleMs, except]);
  return free;
}
