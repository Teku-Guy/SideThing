/**
 * A share of a line, from 0 to 1: the track bar with its knob, and the volume bar.
 * `knob` puts the round handle at the end of the filled part, as the track bar does.
 */
export function ProgressBar({
  value,
  knob = false,
  className = "",
}: {
  value: number;
  knob?: boolean;
  className?: string;
}) {
  const share = Math.round(Math.max(0, Math.min(1, value)) * 10000) / 100;
  return (
    <div className={`relative h-1 rounded-[2px] bg-fg/20 ${className}`}>
      <div className="absolute inset-y-0 left-0 rounded-[2px] bg-fg" style={{ width: `${share}%` }}>
        {knob && (
          <span className="absolute -right-1.5 top-1/2 size-3 -translate-y-1/2 rounded-full bg-fg shadow-[0_1px_4px_rgb(var(--st-bk)/0.5)]" />
        )}
      </div>
    </div>
  );
}
