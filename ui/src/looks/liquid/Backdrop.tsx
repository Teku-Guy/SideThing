/**
 * Liquid's wallpaper, and the two filters its glass bends the wallpaper with.
 *
 * The wallpaper is larger than the screen, so its edges never show. In light mode a white veil
 * lies over it. The filters are SVG displacement maps: `#lgr` for a glass panel and `#lgl`, a
 * stronger one, for a lens. Only Chromium can use an SVG filter as a backdrop filter; other
 * browsers ignore that line in glass.css and keep the plain blur before it.
 */
export function Backdrop() {
  return (
    <>
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
        <div className="absolute -inset-[70px]" style={{ backgroundImage: "var(--st-wallpaper)" }} />
        <div className="absolute inset-0 bg-(--st-veil)" />
      </div>
      <svg aria-hidden="true" width="0" height="0" className="absolute">
        <filter id="lgr" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.009 0.014" numOctaves="1" seed="7" result="n" />
          <feGaussianBlur in="n" stdDeviation="2" result="b" />
          <feDisplacementMap in="SourceGraphic" in2="b" scale="130" xChannelSelector="R" yChannelSelector="G" />
        </filter>
        <filter id="lgl" x="-10%" y="-10%" width="120%" height="120%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.005 0.007" numOctaves="1" seed="3" result="n" />
          <feGaussianBlur in="n" stdDeviation="3" result="b" />
          <feDisplacementMap in="SourceGraphic" in2="b" scale="200" xChannelSelector="R" yChannelSelector="G" />
        </filter>
      </svg>
    </>
  );
}
