/**
 * Every look the UI knows. A look is a folder of the same id: its tokens, its tab bar and its
 * four screens. This file has no components in it, so anything may import it.
 */
export const LOOKS = [
  { id: "green-room", name: "Green Room" },
  { id: "mono", name: "Mono" },
  { id: "vinyl", name: "Vinyl" },
  { id: "bento", name: "Bento" },
  { id: "canvas", name: "Canvas" },
  { id: "aurora", name: "Aurora" },
  { id: "car-mode", name: "Car Mode" },
  { id: "liquid", name: "Liquid" },
] as const;

export type LookId = (typeof LOOKS)[number]["id"];

export const DEFAULT_LOOK: LookId = "green-room";

export function isLook(value: string | null | undefined): value is LookId {
  return LOOKS.some((look) => look.id === value);
}
