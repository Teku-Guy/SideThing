/** Every look the UI knows. A look is a CSS file of tokens with the same id. */
export const LOOKS = [{ id: "green-room", name: "Green Room" }] as const;

export type LookId = (typeof LOOKS)[number]["id"];

export const DEFAULT_LOOK: LookId = "green-room";

export function isLook(value: string | null | undefined): value is LookId {
  return LOOKS.some((look) => look.id === value);
}
