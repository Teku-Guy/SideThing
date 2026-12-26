import { coverUrl } from "../data/media";

/**
 * The cover. With `art`, the picture the player gave, fetched from the core and fitted to the
 * square; under it, and alone when there is none or it does not load, the prototype's drawn sunset,
 * which lives in the look as --st-cover. The caller gives its size, corners and shadow.
 */
export function CoverArt({ className, art }: { className: string; art?: string }) {
  if (!art) return <div aria-hidden="true" className={className} style={{ backgroundImage: "var(--st-cover)" }} />;
  const picture = `url("${coverUrl(art, location.search)}")`;
  return (
    <div
      aria-hidden="true"
      data-cover="art"
      className={className}
      style={{ backgroundImage: `${picture}, var(--st-cover)`, backgroundSize: "cover, auto", backgroundPosition: "center, 0 0" }}
    />
  );
}
