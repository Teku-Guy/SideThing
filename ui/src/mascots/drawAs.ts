import { drawMascot, type MascotState } from "./engine";
import type { Variant } from "./flipbook";
import { MASCOTS, type MascotId } from "./registry";

/** The classes that stand in for the state's own in a variant of `hot` (mascots.css). */
const HOT_AS: Partial<Record<Variant, string>> = { worried: "cn-worried", warm: "cn-worried cn-warm", tired: "cn-worried cn-warm cn-tired" };

/**
 * The campfire's characters love the heat, and beam when it is hot. In a variant of `hot` they get
 * the eyes, the brows and the mouth that every other mascot has there. [theirs, everyone's]
 */
const HAPPY_HOT = [
  ['<path class="fs" d="M98 135l6-7 6 7M126 135l6-7 6 7"/>', '<path class="fs" d="M98 128l11 5M138 128l-11 5"/><circle class="fc" cx="104" cy="137" r="4"/><circle class="fc" cx="132" cy="137" r="4"/>'],
  ['<path class="fc" d="M107 141q11 14 22 0z"/>', '<ellipse class="fc" cx="118" cy="149" rx="4" ry="5"/>'],
] as const;

/**
 * A mascot's drawing in a state, or in a variant of it. The variants of `hot` are its drawing
 * without the class that turns it red, and with one that turns the brows over, from angry to
 * anxious (mascots.css). The drawings themselves are never changed.
 */
export function drawAs(kind: MascotId, state: MascotState, size: number, id: string, variant?: Variant): string {
  const markup = drawMascot(MASCOTS[kind], kind, state, size, id);
  if (state === "music" && variant === "calm") return markup.replace('class="cn cn-music ', 'class="cn cn-music cn-calm ');
  const as = state === "hot" && variant && HOT_AS[variant];
  if (!as) return markup;
  return HAPPY_HOT.reduce((text, [theirs, ours]) => text.replace(theirs, ours), markup.replace('class="cn cn-hot ', `class="cn cn-idle ${as} `));
}
