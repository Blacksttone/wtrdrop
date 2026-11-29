import * as React from "react";

/** Keeps a value between -max and max. */
export const clampTilt = (deg: number, max = 40) => Math.max(-max, Math.min(max, deg));

export interface WaterState { angle: number; vel: number; agitation: number }

/**
 * One physics step (about 1/60 s) of the water surface: a damped spring pulls the surface
 * towards level (target), sideways phone movement pushes it, and waves grow with motion then calm down.
 */
export function stepWater(s: WaterState, target: number, push = 0): WaterState {
  let vel = s.vel + (target - s.angle) * 0.03 + push; // spring towards level + sideways push
  vel *= 0.87; // damping: one soft wobble, then still
  vel = Math.max(-6, Math.min(6, vel));
  const angle = clampTilt(s.angle + vel, 45);
  const agitation = Math.min(1, s.agitation * 0.965 + Math.abs(vel) * 0.06 + Math.abs(push) * 0.15);
  return { angle, vel, agitation };
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/** Water surface angle (degrees) and how rough the waves are (0–1), driven by the phone's tilt and movement. */
export function usePhoneWater() {
  const [state, setState] = React.useState<WaterState>({ angle: 0, vel: 0, agitation: 0 });

  React.useEffect(() => {
    if (typeof window === "undefined" || reducedMotion()) return;
    let target = 0;
    let push = 0;
    let s: WaterState = { angle: 0, vel: 0, agitation: 0 };
    let shown = s;
    let frame = 0;
    let grav: { x: number; y: number } | null = null;
    let lastBuzz = 0;

    const sideways = () => ((screen.orientation?.angle ?? 0) % 360);
    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null) return;
      const a = sideways();
      const raw = a === 90 ? (e.beta ?? 0) : a === 270 ? -(e.beta ?? 0) : e.gamma;
      target = clampTilt(-raw);
    };
    const onMotion = (e: DeviceMotionEvent) => {
      // Sideways movement of the phone (gravity removed) pushes the water the other way.
      let x: number | null = e.acceleration?.x ?? null;
      const g = e.accelerationIncludingGravity;
      if (x == null && g?.x != null && g.y != null) {
        grav = grav ? { x: grav.x * 0.85 + g.x * 0.15, y: grav.y * 0.85 + g.y * 0.15 } : { x: g.x, y: g.y };
        x = g.x - grav.x;
      }
      if (x == null) return;
      if (Math.abs(x) < 0.6) return; // ignore hand tremor
      push += Math.max(-3, Math.min(3, x * 0.22));
      const now = Date.now();
      if (Math.abs(x) > 12 && now - lastBuzz > 900) {
        lastBuzz = now;
        try { navigator.vibrate?.(25); } catch { /* not supported */ }
      }
    };
    let last = performance.now();
    let acc = 0;
    const loop = (now: number) => {
      // Fixed 60 steps a second, so 90/120 Hz screens move the water at the same speed.
      acc = Math.min(acc + (now - last), 100);
      last = now;
      while (acc >= 16.7) {
        s = stepWater(s, target, push);
        push = 0;
        acc -= 16.7;
      }
      if (Math.abs(s.angle - shown.angle) > 0.08 || Math.abs(s.agitation - shown.agitation) > 0.01) {
        shown = s;
        setState(s);
      }
      frame = requestAnimationFrame(loop);
    };
    window.addEventListener("deviceorientation", onOrient);
    window.addEventListener("devicemotion", onMotion);
    frame = requestAnimationFrame(loop);
    return () => {
      window.removeEventListener("deviceorientation", onOrient);
      window.removeEventListener("devicemotion", onMotion);
      cancelAnimationFrame(frame);
    };
  }, []);

  return state;
}
