import * as React from "react";
import boy from "@/assets/signin-boy.webp";
import girl from "@/assets/signin-girl.webp";
import { useLook } from "@/lib/look";

export const LOOK_ART = {
  boy: { src: boy, w: 640, h: 464 },
  girl: { src: girl, w: 640, h: 496 },
} as const;

/**
 * Sign-in hero: our own AI-generated 3D boy or girl (made in Canva for Waterdrop),
 * leaning on the card; follows the look picked on first open.
 * Animated: pop-in, gentle breathing, a floating heart bubble and twinkling sparkles.
 */
export function AuthHero() {
  const look = useLook();
  const art = LOOK_ART[look];
  return (
    <div className="relative mx-auto w-full max-w-[340px]">
      <img key={look} src={art.src} alt="" width={art.w} height={art.h} draggable={false}
        className="relative z-20 block w-full select-none" style={{ animation: "wd-i-pop .7s cubic-bezier(0.22,1,0.36,1) both, wd-i-breathe 3.6s ease-in-out .7s infinite", transformOrigin: "50% 100%" }} />
      <svg aria-hidden viewBox={`0 0 340 ${Math.round((art.h * 340) / art.w)}`} className="pointer-events-none absolute inset-0 z-30 h-full w-full text-primary">
        <g className="wd-i-float">
          <g className="wd-i-pop" style={{ animationDelay: ".8s", transformBox: "fill-box", transformOrigin: "center" }}>
            <rect x="268" y="40" width="50" height="40" rx="13" fill="#fff" stroke="currentColor" strokeWidth="3" />
            <path d="M282 80 l-4 11 l13 -11z" fill="#fff" stroke="currentColor" strokeWidth="3" strokeLinejoin="round" />
            <path d="M293 71 C281 63 282 52 289 52 C292 52 293 55 293 55 C293 55 294 52 297 52 C304 52 305 63 293 71 Z" fill="currentColor" />
          </g>
        </g>
        <path className="wd-i-spark" style={{ transformBox: "fill-box", transformOrigin: "center" }} d="M36 70 q2 9 11 11 q-9 2 -11 11 q-2 -9 -11 -11 q9 -2 11 -11z" fill="currentColor" opacity=".7" />
        <path className="wd-i-spark" style={{ animationDelay: ".9s", transformBox: "fill-box", transformOrigin: "center" }} d="M300 120 q1.5 6 7 7 q-5.5 1.5 -7 7 q-1.5 -5.5 -7 -7 q5.5 -1 7 -7z" fill="#f59e0b" />
        <path className="wd-i-spark" style={{ animationDelay: "1.5s", transformBox: "fill-box", transformOrigin: "center" }} d="M58 20 q1.2 5 6 6 q-4.8 1.2 -6 6 q-1.2 -4.8 -6 -6 q4.8 -1 6 -6z" fill="#fff" />
      </svg>
    </div>
  );
}

/**
 * The chosen boy / girl leaning on a small white card (intro screens).
 * `width` = max picture width in px; the card holds `children` (a title or a hint).
 */
export type KidMove = "breathe" | "hop" | "wiggle" | "nod" | "sway" | "jump";
/** Small, gentle moves with a short rest between them. */
const MOVE: Record<KidMove, string> = {
  breathe: "wd-i-breathe 3.6s ease-in-out", hop: "wd-k-hop 2.4s ease-in-out", wiggle: "wd-k-wiggle 2.6s ease-in-out",
  nod: "wd-k-nod 2.2s ease-in-out", sway: "wd-k-sway 3.2s ease-in-out", jump: "wd-k-jump 2.6s ease-in-out",
};

/**
 * The chosen boy / girl on a small white card (intro screens).
 * `width` = max picture width in px, or `height` = fixed picture height (for slide action pictures);
 * `art` = a slide's own action picture (falls back to the leaning pose);
 * `move` = how the character moves; `accent` = little extras that float around the character.
 */
export function LeaningKid({ width = 300, height, children, delay = 0, art: override, move = "breathe", accent, card }: {
  width?: number; height?: number; children?: React.ReactNode; delay?: number; move?: KidMove; accent?: React.ReactNode;
  /** Replace the white card (e.g. with a button the character stands on). */
  card?: React.ReactNode;
  art?: Partial<Record<"boy" | "girl", { src: string; w: number; h: number }>>;
}) {
  const look = useLook();
  const art = override?.[look] ?? LOOK_ART[look];
  const size = height ? { height, width: "auto", maxWidth: "100%" } : { width, maxWidth: "100%" };
  return (
    <div className="mx-auto w-full" style={{ maxWidth: (height ? Math.round((height * art.w) / art.h) : width) + 40 }}>
      <div className="relative z-20 mx-auto w-fit">
        <img key={`${look}-${art.src}-${move}`} src={art.src} alt="" width={art.w} height={art.h} draggable={false}
          className="relative mx-auto block select-none" style={{ ...size, transformOrigin: "50% 100%",
            animation: `wd-i-pop .6s cubic-bezier(0.22,1,0.36,1) ${delay}s both, ${MOVE[move]} ${delay + 0.6}s infinite` }} />
        {accent && <div aria-hidden className="pointer-events-none absolute inset-0">{accent}</div>}
      </div>
      {card ? <div className="relative z-10 -mt-3">{card}</div>
        : <div className="relative z-10 -mt-3 rounded-[1.6rem] bg-white px-5 pb-4 pt-5 text-center text-slate-900 shadow-xl">{children}</div>}
    </div>
  );
}
