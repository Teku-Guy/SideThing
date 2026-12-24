import type { LookId } from "../looks/ids";
import { FAMILIES, NATIVE, type MascotId } from "./families";

/** The three versions of a character, given any one of them. */
export function familyOf(id: MascotId): readonly [MascotId, MascotId, MascotId] {
  return FAMILIES.find((family) => (family as readonly MascotId[]).includes(id)) ?? FAMILIES[0];
}

/**
 * The mascot the settings ask for. `buddy` is "auto" for the look's own character, or the first
 * version's id of a chosen one; `version` picks among its three. Anything odd falls back to the
 * look's own, first version.
 */
export function buddyFor(settings: { look: LookId; buddy: string; buddyVersion: number }): MascotId {
  const chosen = FAMILIES.find((family) => family[0] === settings.buddy) ?? familyOf(NATIVE[settings.look]);
  return chosen[settings.buddyVersion as 0 | 1 | 2] ?? chosen[0];
}
