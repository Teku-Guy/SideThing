import { useEffect, useState } from "react";
import { Stage } from "./components/Stage";
import { useCarThingInput } from "./input";
import { LOOK_PARTS } from "./looks/registry";
import { loadSettings, saveSettings, SCREENS, type ScreenId } from "./settings";
import { useStandIn } from "./state/useStandIn";

/** One step of the dial is this much of the volume range. */
const VOLUME_STEP = 0.05;

/** `?freeze=1` stops the clock, so a screenshot shows the same moment every time. */
const frozen = () => new URLSearchParams(location.search).get("freeze") === "1";

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [isFrozen] = useState(frozen);
  const { data, actions } = useStandIn(isFrozen);
  const show = (screen: ScreenId) => setSettings((now) => ({ ...now, screen }));

  useEffect(() => saveSettings(settings), [settings]);

  useCarThingInput({
    onButton: (index) => {
      const screen = SCREENS[index];
      if (screen) show(screen);
    },
    onTurn: (steps) => actions.volumeBy(steps * VOLUME_STEP),
    // The dial's press belongs to the screen in front: the timer on Pomodoro, the music elsewhere.
    onPress: () => (settings.screen === "pomodoro" ? actions.togglePomodoro() : actions.togglePlay()),
  });

  const { Tabs, NowPlaying, Pomodoro, Stats, Deck } = LOOK_PARTS[settings.look];

  return (
    <Stage settings={settings}>
      <Tabs current={settings.screen} onPick={show} />
      <main className="relative">
        {settings.screen === "now" && <NowPlaying media={data.media} actions={actions} />}
        {settings.screen === "pomodoro" && <Pomodoro pomodoro={data.pomodoro} media={data.media} actions={actions} />}
        {settings.screen === "stats" && <Stats stats={data.stats} media={data.media} actions={actions} />}
        {settings.screen === "deck" && <Deck deck={data.deck} media={data.media} actions={actions} />}
      </main>
    </Stage>
  );
}
