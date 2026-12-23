/**
 * The cover: the prototype's drawn sunset, which lives in the look as --st-cover.
 * Sized by the class given to it; the default is the big cover on Now playing.
 */
export function CoverArt({
  className = "size-[224px] rounded-[8px] shadow-[0_18px_48px_black] shadow-shade/55",
}: {
  className?: string;
}) {
  return (
    <div
      aria-hidden="true"
      className={className}
      style={{ backgroundImage: "var(--st-cover)" }}
    />
  );
}
