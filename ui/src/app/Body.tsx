import { ErrorBoundary } from "../components/ErrorBoundary";
import { LOOK_PARTS, type ScreenProps } from "../looks/registry";
import { buddyFor } from "../mascots/buddy";
import { Mascot } from "../mascots/Mascot";
import { Empty } from "../moments/Empty";
import { PcOff } from "../moments/PcOff";
import type { Settings } from "../settings";
import type { Layers } from "./layers";

/** What fills the space under the tabs: the look's own screen, or what stands in for it. */
export function Body({
  kind,
  settings,
  frozen,
  at,
  screen,
}: {
  kind: Layers["body"];
  settings: Settings;
  frozen: boolean;
  /** Fixes the time the PC-off screen shows, for screenshots. */
  at?: Date;
  /** What the look's screen is handed. */
  screen: ScreenProps;
}) {
  const { stats, pomodoro } = screen;
  const { NowPlaying, Pomodoro, Stats, Deck } = LOOK_PARTS[settings.look];
  const Screen = { now: NowPlaying, pomodoro: Pomodoro, stats: Stats, deck: Deck }[settings.screen];
  // The buddy naps beside the words, unless it is switched off.
  const napping = settings.buddyShows === "off" ? undefined : <Mascot kind={buddyFor(settings)} state="nap" size={150} still={frozen} />;
  return (
    <ErrorBoundary resetKey={`${settings.screen} ${settings.look}`}>
      {kind === "pcOff" && <PcOff pc={stats.pc} pomodoro={pomodoro} at={at} />}
      {kind === "empty" && settings.screen === "now" && (
        <Empty title="Nothing playing" line={`Start something on ${stats.pc} and it shows up here.`} art={napping} />
      )}
      {kind === "empty" && settings.screen === "deck" && (
        <Empty title="No tiles yet" line="Tiles you set up on the PC show up here." art={napping} />
      )}
      {kind === "screen" && <Screen {...screen} />}
    </ErrorBoundary>
  );
}
