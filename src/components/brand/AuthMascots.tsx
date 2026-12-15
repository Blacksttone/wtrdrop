import boy from "@/assets/signin-boy.webp";

/**
 * Sign-in hero: a cute boy (our own AI-generated 3D art, made in Canva for Waterdrop)
 * leaning on the card. His forearms sit on a white strip that blends into the card.
 * Animated: gentle breathing, a floating heart bubble and twinkling sparkles.
 */
export function AuthHero() {
  return (
    <div className="relative mx-auto w-full max-w-[340px]">
      <img src={boy} alt="" width={640} height={523} draggable={false}
        className="wd-i-breathe relative z-20 block w-full select-none" style={{ animation: "wd-i-pop .7s cubic-bezier(0.22,1,0.36,1) both, wd-i-breathe 3.6s ease-in-out .7s infinite" }} />
      <svg aria-hidden viewBox="0 0 340 278" className="pointer-events-none absolute inset-0 z-30 h-full w-full">
        <g className="wd-i-float">
          <g className="wd-i-pop" style={{ animationDelay: ".8s", transformBox: "fill-box", transformOrigin: "center" }}>
            <rect x="268" y="40" width="50" height="40" rx="13" fill="#fff" stroke="#1d4ed8" strokeWidth="3" />
            <path d="M282 80 l-4 11 l13 -11z" fill="#fff" stroke="#1d4ed8" strokeWidth="3" strokeLinejoin="round" />
            <path d="M293 71 C281 63 282 52 289 52 C292 52 293 55 293 55 C293 55 294 52 297 52 C304 52 305 63 293 71 Z" fill="#2563eb" />
          </g>
        </g>
        <path className="wd-i-spark" style={{ transformBox: "fill-box", transformOrigin: "center" }} d="M36 70 q2 9 11 11 q-9 2 -11 11 q-2 -9 -11 -11 q9 -2 11 -11z" fill="#38bdf8" />
        <path className="wd-i-spark" style={{ animationDelay: ".9s", transformBox: "fill-box", transformOrigin: "center" }} d="M300 120 q1.5 6 7 7 q-5.5 1.5 -7 7 q-1.5 -5.5 -7 -7 q5.5 -1 7 -7z" fill="#f59e0b" />
        <path className="wd-i-spark" style={{ animationDelay: "1.5s", transformBox: "fill-box", transformOrigin: "center" }} d="M58 20 q1.2 5 6 6 q-4.8 1.2 -6 6 q-1.2 -4.8 -6 -6 q4.8 -1 6 -6z" fill="#fff" />
      </svg>
    </div>
  );
}
