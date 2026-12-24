import type { MascotSpec } from "./engine";
import type { MascotId } from "./families";
import { byte } from "./kinds/byte";
import { byteB } from "./kinds/byteB";
import { byteC } from "./kinds/byteC";
import { cairn } from "./kinds/cairn";
import { cairnB } from "./kinds/cairnB";
import { cairnC } from "./kinds/cairnC";
import { cube } from "./kinds/cube";
import { cubeB } from "./kinds/cubeB";
import { cubeC } from "./kinds/cubeC";
import { dial } from "./kinds/dial";
import { dialB } from "./kinds/dialB";
import { dialC } from "./kinds/dialC";
import { disc } from "./kinds/disc";
import { discB } from "./kinds/discB";
import { discC } from "./kinds/discC";
import { drop } from "./kinds/drop";
import { dropB } from "./kinds/dropB";
import { dropC } from "./kinds/dropC";
import { ember } from "./kinds/ember";
import { emberB } from "./kinds/emberB";
import { emberC } from "./kinds/emberC";
import { glyph } from "./kinds/glyph";
import { glyphB } from "./kinds/glyphB";
import { glyphC } from "./kinds/glyphC";
import { mochi } from "./kinds/mochi";
import { mochiB } from "./kinds/mochiB";
import { mochiC } from "./kinds/mochiC";
import { pip } from "./kinds/pip";
import { pipB } from "./kinds/pipB";
import { pipC } from "./kinds/pipC";
import { sol } from "./kinds/sol";
import { solB } from "./kinds/solB";
import { solC } from "./kinds/solC";
import { wave } from "./kinds/wave";
import { waveB } from "./kinds/waveB";
import { waveC } from "./kinds/waveC";
import { wisp } from "./kinds/wisp";
import { wispB } from "./kinds/wispB";
import { wispC } from "./kinds/wispC";

/** Every mascot, by its id. Thirteen characters, three versions of each. */
export const MASCOTS = { byte, byteB, byteC, cairn, cairnB, cairnC, cube, cubeB, cubeC, dial, dialB, dialC, disc, discB, discC, drop, dropB, dropC, ember, emberB, emberC, glyph, glyphB, glyphC, mochi, mochiB, mochiC, pip, pipB, pipC, sol, solB, solC, wave, waveB, waveC, wisp, wispB, wispC } satisfies Record<MascotId, MascotSpec>;

export const isMascot = (value: unknown): value is MascotId => typeof value === "string" && Object.hasOwn(MASCOTS, value);

export { FAMILIES, NATIVE, type MascotId } from "./families";
