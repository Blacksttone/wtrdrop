import * as React from "react";
/**
 * Tiny shared state so the first-run screens don't pile up:
 * the page guide (tour) runs first, the permissions screen waits until it is done.
 */
type State = { tour: boolean; gate: boolean };
const state: State = { tour: false, gate: false };
const subs = new Set<() => void>();

export function setOverlay(key: keyof State, on: boolean) {
  if (state[key] === on) return;
  state[key] = on;
  subs.forEach((f) => f());
}
export const overlayOn = (key: keyof State) => state[key];

/** Calls `fn` once `key` is off (right away if it already is). Returns a cancel function. */
export function whenOff(key: keyof State, fn: () => void): () => void {
  if (!state[key]) { fn(); return () => {}; }
  const check = () => { if (!state[key]) { subs.delete(check); fn(); } };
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
      if (!state.tour && !state.gate) t = window.setTimeout(() => { if (!state.tour && !state.gate) setFree(true); }, settleMs);
    };
    subs.add(update);
    update();
    return () => { subs.delete(update); window.clearTimeout(t); };
  }, [settleMs]);
  return free;
}
