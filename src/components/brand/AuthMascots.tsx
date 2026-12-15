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
