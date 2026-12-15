/**
 * Sign-in characters (our own art): a boy in a blue hoodie resting his chin on
 * his hand, and a puppy, leaning on the card. Back layer = behind the card;
 * front layer = arms and paws over the card's top edge. Animated: blinking,
 * head tilt, wagging tail, floppy ears, panting tongue, floating heart.
 */
const W = 340, H = 226;
const O = "#1e293b";           // outline
const SKIN = "#f6c9a4", HAIR = "#5b3a29", HOOD = "#2563eb", HOOD2 = "#1d4ed8";
const FUR = "#ffffff", PATCH = "#c97a3d";

const eye = (x: number, y: number) =>
  `<g class="wd-i-blink"><ellipse cx="${x}" cy="${y}" rx="8.5" ry="11" fill="#3b2314"/><circle cx="${x + 3}" cy="${y - 4}" r="3.4" fill="#fff"/><circle cx="${x - 2.5}" cy="${y + 4}" r="1.5" fill="#fff"/></g>`;
const dogEye = (x: number, y: number) =>
  `<g class="wd-i-blink"><ellipse cx="${x}" cy="${y}" rx="6.5" ry="8" fill="#2b1a10"/><circle cx="${x + 2.2}" cy="${y - 3}" r="2.6" fill="#fff"/></g>`;

const boy = `
  <path d="M34 214 Q38 150 120 146 Q202 150 206 214 Z" fill="${HOOD}" stroke="${O}" stroke-width="4"/>
  <ellipse cx="120" cy="150" rx="40" ry="11" fill="${HOOD2}" stroke="${O}" stroke-width="3"/>
  <path d="M108 156 v22 M132 156 v22" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round"/>
  <circle cx="108" cy="180" r="3" fill="#e2e8f0"/><circle cx="132" cy="180" r="3" fill="#e2e8f0"/>
  <g class="wd-i-tilt">
    <rect x="108" y="128" width="24" height="22" rx="8" fill="${SKIN}"/>
    <ellipse cx="72" cy="100" rx="9" ry="12" fill="${SKIN}" stroke="${O}" stroke-width="3"/>
    <ellipse cx="168" cy="100" rx="9" ry="12" fill="${SKIN}" stroke="${O}" stroke-width="3"/>
    <circle cx="120" cy="96" r="49" fill="${SKIN}" stroke="${O}" stroke-width="4"/>
    <path d="M70 102 Q60 52 98 42 Q110 22 136 36 Q166 34 172 70 Q178 90 169 104 Q162 76 142 70 Q150 88 126 80 Q116 66 98 76 Q94 64 84 80 Q76 88 70 102 Z" fill="${HAIR}" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/>
    <path d="M108 40 q8 -14 22 -10 M140 42 q10 -6 18 4" stroke="#7a5038" stroke-width="3" fill="none" stroke-linecap="round"/>
    <path d="M92 86 q9 -6 18 -1 M130 85 q9 -5 18 1" stroke="${HAIR}" stroke-width="4" fill="none" stroke-linecap="round"/>
    ${eye(101, 102)}${eye(139, 102)}
    <ellipse cx="88" cy="120" rx="9" ry="5.5" fill="#fb7185" opacity=".5"/><ellipse cx="152" cy="120" rx="9" ry="5.5" fill="#fb7185" opacity=".5"/>
    <path d="M110 120 q10 11 22 0" stroke="${O}" stroke-width="3.5" fill="none" stroke-linecap="round"/>
  </g>
  <!-- right arm up, fist under the chin -->
  <path d="M198 208 Q188 160 160 144" stroke="${O}" stroke-width="31" fill="none" stroke-linecap="round"/>
  <path d="M198 208 Q188 160 160 144" stroke="${HOOD}" stroke-width="25" fill="none" stroke-linecap="round"/>
  <rect x="146" y="144" width="22" height="7" rx="3" fill="#0f172a" transform="rotate(30 157 147)"/>
  <circle cx="153" cy="134" r="15" fill="${SKIN}" stroke="${O}" stroke-width="3.5"/>
  <path d="M144 130 q5 -4 10 0 M146 137 q5 -3 10 1" stroke="#c2410c" stroke-width="2" fill="none" stroke-linecap="round" opacity=".6"/>`;

const dog = `
  <g class="wd-i-wag"><path d="M296 172 Q318 154 312 130" stroke="${O}" stroke-width="15" fill="none" stroke-linecap="round"/><path d="M296 172 Q318 154 312 130" stroke="${PATCH}" stroke-width="10" fill="none" stroke-linecap="round"/></g>
  <path d="M228 214 Q230 160 266 156 Q302 160 304 214 Z" fill="${FUR}" stroke="${O}" stroke-width="4"/>
  <g class="wd-i-tilt2">
    <circle cx="266" cy="120" r="39" fill="${FUR}" stroke="${O}" stroke-width="4"/>
    <path d="M266 84 Q296 86 300 118 Q288 104 272 104 Z" fill="${PATCH}"/>
    <g class="wd-i-flop"><path d="M236 92 Q212 96 218 134 Q232 140 242 112 Z" fill="${PATCH}" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/></g>
    <g class="wd-i-flop" style="animation-delay:.4s"><path d="M296 92 Q320 96 314 134 Q300 140 290 112 Z" fill="${PATCH}" stroke="${O}" stroke-width="3.5" stroke-linejoin="round"/></g>
    ${dogEye(252, 114)}${dogEye(281, 114)}
    <ellipse cx="266" cy="136" rx="19" ry="13" fill="#fff" stroke="${O}" stroke-width="2.5"/>
    <ellipse cx="266" cy="129" rx="7" ry="5" fill="${O}"/>
    <path d="M256 138 q10 8 20 0" stroke="${O}" stroke-width="2.5" fill="none" stroke-linecap="round"/>
    <g class="wd-i-pant"><path d="M261 141 h10 v8 a5 5 0 0 1 -10 0 z" fill="#fb7185" stroke="${O}" stroke-width="2"/></g>
    <ellipse cx="244" cy="128" rx="6" ry="3.5" fill="#fb7185" opacity=".5"/><ellipse cx="288" cy="128" rx="6" ry="3.5" fill="#fb7185" opacity=".5"/>
  </g>`;

const extras = `
  <g class="wd-i-float"><g class="wd-i-pop" style="animation-delay:.5s;transform-box:fill-box;transform-origin:center">
    <rect x="284" y="10" width="46" height="36" rx="12" fill="#fff" stroke="${O}" stroke-width="3"/>
    <path d="M296 46 l-4 11 l13 -11z" fill="#fff" stroke="${O}" stroke-width="3" stroke-linejoin="round"/>
    <path d="M307 37 C296 30 297 21 303 21 C306 21 307 24 307 24 C307 24 308 21 311 21 C317 21 318 30 307 37 Z" fill="#0b6bcb"/>
  </g></g>
  <path class="wd-i-spark" style="transform-box:fill-box;transform-origin:center" d="M30 46 q2 8 10 10 q-8 2 -10 10 q-2 -8 -10 -10 q8 -2 10 -10z" fill="#38bdf8"/>
  <path class="wd-i-spark" style="animation-delay:.9s;transform-box:fill-box;transform-origin:center" d="M214 18 q1.5 6 7 7 q-5.5 1.5 -7 7 q-1.5 -5.5 -7 -7 q5.5 -1 7 -7z" fill="#f59e0b"/>`;

const back = `${extras}${dog}${boy}`;

/** Arms and paws resting on the card. */
const front = `
  <g class="wd-i-wave">
    <path d="M40 200 Q90 192 150 200" stroke="${O}" stroke-width="30" fill="none" stroke-linecap="round"/>
    <path d="M40 200 Q90 192 150 200" stroke="${HOOD}" stroke-width="24" fill="none" stroke-linecap="round"/>
    <circle cx="160" cy="200" r="14" fill="${SKIN}" stroke="${O}" stroke-width="3.5"/>
  </g>
  <ellipse cx="248" cy="200" rx="15" ry="12" fill="${FUR}" stroke="${O}" stroke-width="3.5"/>
  <ellipse cx="286" cy="200" rx="15" ry="12" fill="${FUR}" stroke="${O}" stroke-width="3.5"/>
  <path d="M242 203 v6 M248 204 v6 M254 203 v6 M280 203 v6 M286 204 v6 M292 203 v6" stroke="${O}" stroke-width="2" stroke-linecap="round" opacity=".55"/>`;

export function AuthMascotsBack() {
  return <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="mx-auto block w-full max-w-[340px]" dangerouslySetInnerHTML={{ __html: back }} />;
}
export function AuthMascotsFront() {
  return <svg aria-hidden viewBox={`0 0 ${W} ${H}`} className="pointer-events-none absolute inset-x-0 top-0 z-20 mx-auto block w-full max-w-[340px]" dangerouslySetInnerHTML={{ __html: front }} />;
}
