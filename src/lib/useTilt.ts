import * as React from "react";

/** Keeps a value between -max and max. */
export const clampTilt = (deg: number, max = 40) => Math.max(-max, Math.min(max, deg));

/** True when the change in acceleration (m/s², gravity included) between two readings looks like a shake. */
export function isShake(prev: { x: number; y: number; z: number } | null, next: { x: number; y: number; z: number }, threshold = 22) {
  if (!prev) return false;
  return Math.abs(next.x - prev.x) + Math.abs(next.y - prev.y) + Math.abs(next.z - prev.z) > threshold;
}

const reducedMotion = () => typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

/**
 * Phone tilt (left/right, degrees) smoothed for the water surface, plus a counter that goes up on every shake.
 * Works in the Android app and mobile browsers; on desktop nothing moves.
 */
export function usePhoneTilt() {
  const [tilt, setTilt] = React.useState(0);
  const [shakes, setShakes] = React.useState(0);

  React.useEffect(() => {
    if (typeof window === "undefined" || reducedMotion()) return;
    let target = 0;
    let current = 0;
    let frame = 0;
    let last: { x: number; y: number; z: number } | null = null;
    let lastShake = 0;

    const onOrient = (e: DeviceOrientationEvent) => {
      if (e.gamma == null) return;
      // Landscape screens swap the axes.
      const angle = (screen.orientation?.angle ?? 0) % 360;
      const raw = angle === 90 ? (e.beta ?? 0) : angle === 270 ? -(e.beta ?? 0) : e.gamma;
      target = clampTilt(-raw); // water stays level while the phone turns
    };
    const onMotion = (e: DeviceMotionEvent) => {
      const a = e.accelerationIncludingGravity;
      if (a?.x == null || a.y == null || a.z == null) return;
      const next = { x: a.x, y: a.y, z: a.z };
      const now = Date.now();
      if (isShake(last, next) && now - lastShake > 900) {
        lastShake = now;
        setShakes((n) => n + 1);
        try { navigator.vibrate?.(30); } catch { /* not supported */ }
      }
      last = next;
    };
    const loop = () => {
      current += (target - current) * 0.12;
      setTilt((t) => (Math.abs(t - current) > 0.2 ? current : t));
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

  return { tilt, shakes };
}
