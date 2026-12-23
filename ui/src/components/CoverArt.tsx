/**
 * The cover: the prototype's drawn sunset, which lives in the look as --st-cover.
 * The caller gives its size, corners and shadow.
 */
export function CoverArt({ className }: { className: string }) {
  return <div aria-hidden="true" className={className} style={{ backgroundImage: "var(--st-cover)" }} />;
}
