import type { ReactNode } from "react";
import type { LookId } from "../looks/ids";

/*
 * The pictures in the Buddy home that need colours of their own: the sky in the window, and one
 * thing for each look. They are drawings and hold still, like the mascots beside them, which is
 * why they are in this folder: it is the one place fixed colours are allowed.
 */

/** What is seen through the window, 136 by 150: a sun and a cloud by day, a moon and stars by night. */
export function Sky({ night }: { night: boolean }) {
  return (
    <svg aria-hidden viewBox="0 0 136 150" className="absolute inset-0 in-data-[mode=dark]:opacity-85">
      {night ? (
        <>
          <path d="M0 0h136v150H0z" fill="#18203f" />
          <path d="M0 96h136v54H0z" fill="#27305a" />
          <path d="M0 132Q34 112 70 126T136 118v32H0z" fill="#0f1530" />
          <path d="M104 48a21 21 0 1 1-24-26a17 17 0 0 0 24 26z" fill="#ffe9ad" />
          <g fill="#fff">
            <circle cx="32" cy="38" r="2.5" />
            <circle cx="46" cy="94" r="2" />
            <circle cx="112" cy="90" r="1.8" />
            <circle cx="18" cy="72" r="1.5" />
          </g>
        </>
      ) : (
        <>
          <path d="M0 0h136v150H0z" fill="#8ccbf2" />
          <path d="M0 84h136v66H0z" fill="#bfe4f8" />
          <circle cx="98" cy="42" r="26" fill="#fff3bf" opacity="0.5" />
          <circle cx="98" cy="42" r="18" fill="#ffd257" />
          <path d="M20 78a10 10 0 0 1 3-19a15 15 0 0 1 28-3a11 11 0 0 1 9 22z" fill="#fff" />
          <path d="M0 132Q34 108 70 124T136 116v34H0z" fill="#7fbf86" />
        </>
      )}
    </svg>
  );
}

/** One thing for each look, 130 by 110, standing on the bottom edge. */
const THINGS: Record<LookId, { shown: string; art: ReactNode }> = {
  // A studio microphone.
  "green-room": {
    shown: "in-data-[look=green-room]:block",
    art: (
      <>
        <path d="M65 74v30M42 106h46" fill="none" strokeWidth="5" strokeLinecap="round" className="stroke-fg/45" />
        <path d="M38 40v6a27 27 0 0 0 54 0v-6" fill="none" strokeWidth="4" strokeLinecap="round" className="stroke-fg/45" />
        <rect x="47" y="4" width="36" height="58" rx="18" fill="#3c4046" />
        <path d="M47 20h36M47 28h36M47 36h36" stroke="#6b7178" strokeWidth="2.5" />
        <rect x="47" y="42" width="36" height="5" className="fill-acc" />
      </>
    ),
  },
  // Three books, the top one left open.
  mono: {
    shown: "in-data-[look=mono]:block",
    art: (
      <g strokeWidth="2.5" strokeLinejoin="round" className="fill-room stroke-fg/70">
        <path d="M18 92h94v16H18zM26 76h80v16H26zM16 60h84v16H16z" />
        <path d="M65 56Q46 40 24 50v-6Q46 34 65 48Q84 34 106 44v6Q84 40 65 56z" />
        <path d="M34 92v16M42 76v16M30 60v16" />
      </g>
    ),
  },
  // A crate of records.
  vinyl: {
    shown: "in-data-[look=vinyl]:block",
    art: (
      <>
        <circle cx="86" cy="42" r="32" fill="#17120f" />
        <circle cx="86" cy="42" r="22" fill="none" stroke="#3a332e" strokeWidth="1.6" />
        <circle cx="86" cy="42" r="11" fill="#e2673a" />
        <path d="M22 26l44-5 5 48H26z" fill="#d98a4b" />
        <path d="M34 20l44 2-3 48H34z" fill="#efe0c8" />
        <circle cx="55" cy="42" r="11" fill="#b8502a" />
        <path d="M12 58h106l-5 50H17z" fill="#8a5a3c" />
        <path d="M14 74h102M16 91h98" stroke="#6b432b" strokeWidth="3" />
        <rect x="50" y="78" width="30" height="8" rx="4" fill="#4d2f1d" />
      </>
    ),
  },
  // Building blocks.
  bento: {
    shown: "in-data-[look=bento]:block",
    art: (
      <>
        <rect x="14" y="66" width="42" height="42" rx="9" fill="#8f79ee" />
        <rect x="60" y="66" width="42" height="42" rx="9" fill="#f3a64a" />
        <rect x="36" y="22" width="42" height="42" rx="9" fill="#54b98d" />
        <circle cx="35" cy="87" r="9" fill="#fff" opacity="0.8" />
        <path d="M81 77l10 19H71z" fill="#fff" opacity="0.8" />
        <rect x="49" y="35" width="16" height="16" rx="3" fill="#fff" opacity="0.8" />
        <circle cx="114" cy="97" r="11" fill="#e5637f" />
      </>
    ),
  },
  // An easel with a small landscape.
  canvas: {
    shown: "in-data-[look=canvas]:block",
    art: (
      <>
        <path d="M65 4v14M40 70l-14 38M90 70l14 38M65 70v34" fill="none" stroke="#a8754a" strokeWidth="5" strokeLinecap="round" />
        <rect x="20" y="14" width="90" height="62" rx="3" fill="#fffaf0" />
        <path d="M25 19h80v52H25z" fill="#f6b27a" />
        <circle cx="80" cy="37" r="9" fill="#fff0c2" />
        <path d="M25 56l24-16 20 14 14-8 22 12v13H25z" fill="#6a4a8c" />
        <path d="M18 76h94" stroke="#a8754a" strokeWidth="6" strokeLinecap="round" />
      </>
    ),
  },
  // A telescope.
  aurora: {
    shown: "in-data-[look=aurora]:block",
    art: (
      <>
        <path d="M62 58L36 106M62 58l28 48M62 58v44" fill="none" stroke="#8c87a8" strokeWidth="5" strokeLinecap="round" />
        <g transform="rotate(-28 62 48)">
          <rect x="14" y="40" width="26" height="16" rx="3" fill="#6d5fb8" />
          <rect x="36" y="36" width="46" height="24" rx="4" fill="#8f7ce0" />
          <rect x="78" y="31" width="32" height="34" rx="5" fill="#b3a4f5" />
          <rect x="106" y="29" width="7" height="38" rx="3" fill="#5ed6c8" />
        </g>
        <circle cx="62" cy="58" r="7" fill="#5b5480" />
      </>
    ),
  },
  // A toy car.
  "car-mode": {
    shown: "in-data-[look=car-mode]:block",
    art: (
      <>
        <path d="M30 70l13-24q3-6 10-6h30q6 0 10 5l19 25z" fill="#cfe6f5" />
        <path d="M66 40v30" stroke="#d8402f" strokeWidth="6" />
        <path d="M10 94V80q0-10 11-11h86q15 1 15 15v10q0 4-5 4H15q-5 0-5-4z" fill="#d8402f" />
        <path d="M112 78h10v8h-10z" fill="#ffe08a" />
        <g fill="#26262b">
          <circle cx="37" cy="96" r="13" />
          <circle cx="95" cy="96" r="13" />
        </g>
        <g fill="#c9ccd2">
          <circle cx="37" cy="96" r="5.5" />
          <circle cx="95" cy="96" r="5.5" />
        </g>
      </>
    ),
  },
  // A fish bowl.
  liquid: {
    shown: "in-data-[look=liquid]:block",
    art: (
      <>
        <path d="M40 16h50Q118 34 118 66Q118 92 96 106H34Q12 92 12 66Q12 34 40 16z" fill="#fff" opacity="0.35" />
        <path d="M17 50h96q5 8 5 16q0 26-22 40H34Q12 92 12 66q0-8 5-16z" fill="#4fb4ef" opacity="0.75" />
        <path d="M26 98q38-12 78 0l-8 8H34z" fill="#f0d59a" />
        <path d="M34 98Q26 84 34 74Q42 84 38 98z" fill="#48a866" />
        <path d="M58 74q14-14 30 0q-16 14-30 0zM60 74l-12-9v18z" fill="#ff8a3c" />
        <circle cx="80" cy="72" r="2.2" fill="#2b2622" />
        <g fill="#fff" opacity="0.8">
          <circle cx="94" cy="62" r="2.5" />
          <circle cx="98" cy="55" r="1.8" />
        </g>
        <path d="M38 16h54" fill="none" stroke="#fff" strokeWidth="5" strokeLinecap="round" />
      </>
    ),
  },
};

/** Something of the look's own on the floor at the right. All eight are there, and the look on the stage picks one. */
export function Keepsake() {
  return Object.entries(THINGS).map(([look, { shown, art }]) => (
    <svg key={look} aria-hidden width="130" height="110" viewBox="0 0 130 110" className={`absolute top-[298px] left-[612px] hidden ${shown}`}>
      <ellipse cx="65" cy="106" rx="60" ry="4" className="fill-fg/15" />
      {art}
    </svg>
  ));
}
