import { MASCOT_STATES, type MascotState } from "./engine";
import { Mascot } from "./Mascot";
import { FAMILIES, isMascot, MASCOTS, type MascotId } from "./registry";

/**
 * A page for looking at the mascots, not part of the device's screens:
 *   ?gallery=mascots                    every character, all three versions
 *   ?gallery=mascots&mascot=wave        one mascot in all six states
 *   ?gallery=mascots&mascot=wave&state=music&still=1   one alone, large, for a screenshot
 *   add &variant=worried to state=hot for the nervous face of a hold
 *   add &plain=1 for a plain grey behind it, as scripts/mascot-compare.mjs uses
 */
export function Gallery() {
  const query = new URLSearchParams(location.search);
  const one = query.get("mascot");
  const state = MASCOT_STATES.find((item) => item === query.get("state"));
  const still = query.get("still") === "1";
  if (isMascot(one) && state) {
    return (
      <div data-plain={query.get("plain") === "1" || undefined} className="absolute inset-0 grid place-items-center">
        <Mascot kind={one} state={state} variant={query.get("variant") === "worried" ? "worried" : undefined} size={300} still={still} />
      </div>
    );
  }
  if (isMascot(one)) {
    return (
      <div className="absolute inset-0 grid grid-cols-3 place-items-center p-4">
        {MASCOT_STATES.map((item: MascotState) => (
          <div key={item} className="text-center text-[14px] text-sub">
            <Mascot kind={one} state={item} size={170} still={still} />
            <div>{item}</div>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="absolute inset-0 overflow-y-auto p-4">
      {FAMILIES.map((family) => (
        <div key={family[0]} className="mb-2 grid grid-cols-3 place-items-center">
          {family.map((kind: MascotId) => (
            <div key={kind} className="text-center text-[14px] text-sub">
              <Mascot kind={kind} size={150} still={still} />
              <div>
                {MASCOTS[kind].name} · {MASCOTS[kind].vname}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
