import { canBuddy, dropMascot, hand, heart, sparkle } from "@/components/water/stickerArt";

const W = 320, H = 196;
/** Bodies: drawn behind the card (the card covers their lower half). */
const back = `${dropMascot(118, 118, 58, { open: true })}${canBuddy(238, 112, 82)}
  <g class="wd-i-pop" style="animation-delay:.6s;transform-origin:292px 30px"><rect x="270" y="10" width="44" height="34" rx="12" fill="#fff" stroke="#1e293b" stroke-width="3"/><path d="M282 44 l-4 10 l12 -10z" fill="#fff" stroke="#1e293b" stroke-width="3" stroke-linejoin="round"/>${heart(292, 31, 11, "#0b6bcb")}</g>
  ${sparkle(30, 40, 10, "#38bdf8")}${sparkle(190, 18, 7, "#f59e0b")}`;
/** Hands: drawn over the card's top edge. */
const front = `${hand(84, 168, 19)}${hand(152, 168, 19)}${hand(212, 168, 16, "#bae6fd")}${hand(264, 168, 16, "#bae6fd")}`;

/** Waterdrop's drop mascot and can buddy leaning on the sign-in card. */
export function AuthMascotsBack() {
  return <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[320px]" dangerouslySetInnerHTML={{ __html: back }} />;
}
export function AuthMascotsFront() {
  return <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto block w-full max-w-[320px]" dangerouslySetInnerHTML={{ __html: front }} />;
}
