/**
 * Aurora's sky: three large blurred lights behind every screen. Their colours are tokens, so
 * the look can shift them per screen and for light mode. They sit under everything else in
 * the stage. The prototype drifts them slowly; motion is a later ticket.
 */
export function Backdrop() {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 overflow-hidden">
      <i className="absolute -left-[90px] -top-[70px] h-[360px] w-[420px] rounded-full bg-blob-1 opacity-(--st-blob-opacity) blur-[70px]" />
      <i className="absolute -bottom-[130px] -right-[110px] h-[400px] w-[460px] rounded-full bg-blob-2 opacity-(--st-blob-opacity) blur-[70px]" />
      <i className="absolute -top-[150px] right-[60px] h-[280px] w-[320px] rounded-full bg-blob-3 opacity-55 blur-[70px]" />
    </div>
  );
}
