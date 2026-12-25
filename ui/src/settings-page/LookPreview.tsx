import type { CSSProperties, ReactNode } from "react";
import { Icon } from "../components/Icon";
import type { LookId } from "../looks/ids";
import type { Mode } from "../settings";

/**
 * A look in small: its Now playing, or for Mono its timer, boiled down to the few shapes that make
 * it that look. `data-look` and `data-mode` make that look's tokens apply inside this element and
 * nowhere else, so every colour, corner and typeface is the look's own.
 *
 * Each drawing is laid out at the size of the real screen, 800x480, and scaled down as one piece.
 * Its words are far larger than on the real screen, or they would be dust. Plain boxes and
 * gradients only: no blur and no movement, because eight of these stand on one page.
 */
const SCENES: Record<LookId, () => ReactNode> = {
  // Pill tabs, and the strip of the mini player along the bottom.
  "green-room": () => (
    <>
      <Tabs className="h-[46px] rounded-full bg-chip" on="bg-acc" />
      <i className="absolute left-[40px] top-[108px] size-[216px] rounded-[16px]" style={COVER} />
      <Words className="left-[290px] top-[104px] text-[86px] font-extrabold tracking-[-3px]" />
      <Bar className="left-[290px] right-[40px] top-[300px] h-[12px] rounded-full" />
      <div className="absolute inset-x-[24px] bottom-[20px] flex h-[104px] items-center gap-[24px] rounded-[20px] bg-mini px-[20px]">
        <i className="size-[68px] rounded-[10px]" style={COVER} />
        <i className="h-[14px] w-[240px] rounded-full bg-fg/60" />
        <Play className="ml-auto size-[72px] rounded-full bg-fg text-[38px] text-bk" />
      </div>
    </>
  ),
  // Thin figures and hairlines on nothing.
  mono: () => (
    <>
      <Tabs className="h-[8px] bg-fg/25" on="bg-fg" />
      <div className="absolute left-[44px] top-[106px] text-[236px] font-extralight leading-none tracking-[-12px]">37:42</div>
      <i className="absolute inset-x-[48px] bottom-[64px] h-[6px] bg-track" />
      <i className="absolute bottom-[64px] left-[48px] h-[6px] w-[300px] bg-fg" />
      <i className="absolute bottom-[54px] left-[336px] size-[26px] rounded-full bg-fg" />
    </>
  ),
  // The record peeks out of its sleeve.
  vinyl: () => (
    <>
      <Tabs className="h-[10px] bg-fg/20" on="bg-acc" />
      {/* Drawn at a quarter of its size and enlarged, or its fine grooves would blur into a pattern. */}
      <i className="absolute left-[172px] top-[92px] size-[68px] origin-top-left scale-[4] rounded-full" style={{ backgroundImage: "var(--st-disc-sheen), var(--st-disc)" }} />
      <i className="absolute left-[172px] top-[92px] size-[272px] rounded-full border-[4px] border-fg/20" />
      <i className="absolute left-[40px] top-[88px] size-[280px] rounded-[6px]" style={COVER} />
      <Words className="left-[474px] top-[118px] text-[88px] font-extrabold tracking-[-3px]" />
      <Bar className="left-[40px] right-[210px] bottom-[52px] h-[12px] rounded-full" fill="bg-acc" />
      <Play className="absolute bottom-[14px] right-[64px] size-[92px] rounded-full bg-acc text-[48px] text-ink" />
    </>
  ),
  // A tray of cards, one job each. Its play button and track are green, its timer violet.
  bento: () => (
    <>
      <i className="absolute left-[20px] top-[20px] h-[280px] w-[290px] rounded-[32px]" style={COVER} />
      <div className={`${CARD} left-[328px] right-[20px] top-[20px] h-[280px]`}>
        <Words className="left-[36px] top-[36px] text-[80px] font-extrabold tracking-[-3px]" />
        <Bar className="inset-x-[36px] bottom-[36px] h-[12px] rounded-full" fill="bg-ok" />
      </div>
      <div className={`${CARD} bottom-[20px] left-[20px] grid h-[142px] w-[290px] place-items-center`}>
        <Play className="size-[100px] rounded-full bg-ok text-[52px] text-ink" />
      </div>
      <div className={`${CARD} bottom-[20px] left-[328px] h-[142px] w-[217px]`}>
        <Figure bar="w-[96px] bg-acc">37</Figure>
      </div>
      <div className={`${CARD} bottom-[20px] right-[20px] h-[142px] w-[217px]`}>
        <Figure bar="w-[130px] bg-warn">87%</Figure>
      </div>
    </>
  ),
  // Words straight on the picture, low down.
  canvas: () => (
    <>
      <Tabs className="h-[10px] rounded-full bg-fg/35" on="bg-fg" />
      <Words className="bottom-[96px] left-[40px] text-[104px] font-extrabold tracking-[-4px]" oneLine />
      <Play className="absolute bottom-[100px] right-[40px] size-[104px] rounded-full bg-acc text-[54px] text-ink" />
      <Bar className="inset-x-[40px] bottom-[48px] h-[12px] rounded-full" />
    </>
  ),
  // Glass over the lights of the sky: the pill of tabs, and a panel for the track.
  aurora: () => (
    <>
      <div className="absolute inset-x-[28px] top-[20px] flex h-[64px] rounded-full border-[3px] border-tabs-line p-[6px]" style={{ backgroundImage: "var(--st-tabs-bg)" }}>
        <i className="h-full w-1/4 rounded-full bg-tab-on" />
      </div>
      <i className="absolute left-[40px] top-[128px] size-[290px] rounded-[52px]" style={COVER} />
      <div className="absolute bottom-[56px] left-[366px] right-[28px] top-[122px] rounded-[48px] border-[3px] border-glass-line" style={{ backgroundImage: "var(--st-glass)" }}>
        <Words className="left-[32px] top-[24px] text-[78px] font-extrabold tracking-[-3px]" />
        <i className="absolute bottom-[26px] left-[36px] size-[76px] rounded-full border-[3px] border-control-line bg-chip" />
        <Play className="absolute bottom-[16px] left-[152px] size-[96px] rounded-full bg-acc text-[50px] text-ink" />
        <i className="absolute bottom-[26px] right-[36px] size-[76px] rounded-full border-[3px] border-control-line bg-chip" />
      </div>
    </>
  ),
  // One huge title, and the track along the very bottom edge.
  "car-mode": () => (
    <>
      <Words className="left-[36px] top-[36px] text-[150px] font-extrabold tracking-[-6px]" />
      <i className="absolute right-[36px] top-[60px] size-[250px] rounded-[20px]" style={COVER} />
      <Play className="absolute bottom-[44px] left-[40px] size-[104px] rounded-full bg-acc text-[54px] text-ink" />
      <Bar className="inset-x-0 bottom-0 h-[24px]" fill="bg-acc" />
    </>
  ),
  // Clear capsules with a bright rim over the wallpaper.
  liquid: () => (
    <>
      <div className={`${CAPSULE} inset-x-[24px] top-[20px] h-[72px] p-[6px]`}>
        <i className="block h-full w-1/4 rounded-full bg-acc" />
      </div>
      <i className="absolute left-[40px] top-[122px] size-[212px] rounded-[56px]" style={COVER} />
      <Words className="left-[288px] top-[126px] text-[92px] font-bold tracking-[-3px]" />
      <div className={`${CAPSULE} bottom-[20px] left-[150px] flex h-[108px] w-[330px] items-center justify-center`}>
        <Play className="size-[80px] rounded-full bg-acc text-[42px] text-ink" />
      </div>
      <div className={`${CAPSULE} bottom-[20px] left-[504px] h-[108px] w-[170px]`}>
        <Bar className="inset-x-[34px] top-[44px] h-[14px] rounded-full" />
      </div>
    </>
  ),
};

const COVER: CSSProperties = { backgroundImage: "var(--st-cover)" };
const CARD = "absolute rounded-[32px] border-[3px] border-fg/6 bg-card";
const CAPSULE = "absolute rounded-full border-[4px] border-line bg-chip";

/** The four screens, as four marks along the top. The first is the one that is on. */
function Tabs({ className, on }: { className: string; on: string }) {
  return (
    <div className="absolute inset-x-[40px] top-[28px] flex gap-[28px]">
      {[on, "", "", ""].map((extra, place) => (
        <i key={place} className={`relative flex-1 overflow-hidden ${className}`}>
          {extra ? <i className={`absolute inset-0 ${extra}`} /> : null}
        </i>
      ))}
    </div>
  );
}

function Words({ className, oneLine = false }: { className: string; oneLine?: boolean }) {
  return (
    <div className={`absolute whitespace-nowrap leading-[0.94] ${className}`}>
      Night{oneLine ? " " : <br />}
      Drive
    </div>
  );
}

function Bar({ className, fill = "bg-fg" }: { className: string; fill?: string }) {
  return (
    <div className={`absolute overflow-hidden bg-fg/25 ${className}`}>
      <i className={`block h-full w-[45%] ${fill}`} />
    </div>
  );
}

function Play({ className }: { className: string }) {
  return (
    <span className={`grid place-items-center ${className}`}>
      <Icon name="pause" />
    </span>
  );
}

function Figure({ bar, children }: { bar: string; children: ReactNode }) {
  return (
    <>
      <div className="absolute left-[26px] top-[16px] text-[68px] font-extrabold leading-none tracking-[-2px]">{children}</div>
      <i className="absolute inset-x-[26px] bottom-[20px] h-[12px] rounded-full bg-fg/15" />
      <i className={`absolute bottom-[20px] left-[26px] h-[12px] rounded-full ${bar}`} />
    </>
  );
}

/**
 * `width` is in pixels, and the height follows. A look whose background is a component sets
 * `--st-preview-bg` to a CSS `background` that stands in for it. The wrapper clears that token, or a
 * look without one would inherit it from the look that is on.
 */
export function LookPreview({ look, mode, width }: { look: LookId; mode: Mode; width: number }) {
  return (
    <span aria-hidden="true" className="block shrink-0" style={{ "--st-preview-bg": "initial" } as CSSProperties}>
      <span
        data-look={look}
        data-mode={mode}
        data-screen="now"
        className="relative block overflow-hidden rounded-[10px] border border-line bg-bk text-left font-look text-fg"
        style={{ width, height: width * 0.6 }}
      >
        <span
          className="absolute left-0 top-0 block h-[480px] w-[800px] origin-top-left"
          style={{ background: "var(--st-preview-bg, var(--st-wash, none))", transform: `scale(${width / 800})` }}
        >
          {SCENES[look]()}
        </span>
      </span>
    </span>
  );
}
