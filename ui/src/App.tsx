import { useEffect, useState } from "react";
import { Stage } from "./components/Stage";
import { useCarThingInput } from "./input";
import { LOOK_PARTS } from "./looks/registry";
import { loadSettings, saveSettings, SCREENS, type ScreenId } from "./settings";
import { startPage, stepPage, type PageEvent, type PageState } from "./settings-page/model";
import { applyValues, ROWS, valuesOf } from "./settings-page/rows";
import { SettingsPage } from "./settings-page/SettingsPage";
import { useStandIn } from "./state/useStandIn";

/** One step of the dial is this much of the volume range. */
const VOLUME_STEP = 0.05;

/** `?freeze=1` stops the clock, so a screenshot shows the same moment every time. */
/**
 * What opens Settings. The owner has not settled this, so it is one place to change:
 * a press of the small settings button, a hold of the dial, or both.
 */
const OPEN_SETTINGS_WITH = { settingsButton: true, dialHold: true };

/** `?settings=1` starts with Settings open, for screenshots. */
const startsOpen = () => new URLSearchParams(location.search).get("settings") === "1";

const frozen = () => new URLSearchParams(location.search).get("freeze") === "1";

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [isFrozen] = useState(frozen);
  const { data, actions } = useStandIn(isFrozen);
  const show = (screen: ScreenId) => setSettings((now) => ({ ...now, screen }));

  useEffect(() => saveSettings(settings), [settings]);

  const [page, setPage] = useState<PageState | null>(() => (startsOpen() ? startPage(ROWS, valuesOf(settings)) : null));
  const openSettings = () => setPage(startPage(ROWS, valuesOf(settings)));
  // Every step of the page is applied to the settings at once: a row that changes in place
  // moves its value as the dial turns, and a row with its own page moves it only on a press.
  const onPageEvent = (event: PageEvent) => {
    if (!page) return;
    const result = stepPage(ROWS, page, event);
    setSettings((now) => applyValues(now, result.state.values));
    setPage(result.close ? null : result.state);
  };

  useCarThingInput({
    onButton: (index) => {
      const screen = SCREENS[index];
      if (!screen) return;
      setPage(null);
      show(screen);
    },
    // While Settings is open the dial belongs to it. Otherwise a turn is the volume, and a
    // press belongs to the screen in front: the timer on Pomodoro, the music elsewhere.
    onTurn: (steps) => (page ? onPageEvent({ type: "turn", steps }) : actions.volumeBy(steps * VOLUME_STEP)),
    onPress: () => {
      if (page) onPageEvent({ type: "press" });
      else if (settings.screen === "pomodoro") actions.togglePomodoro();
      else actions.togglePlay();
    },
    onHold: () => {
      if (!page && OPEN_SETTINGS_WITH.dialHold) openSettings();
    },
    onSettingsButton: () => {
      if (page) setPage(null);
      else if (OPEN_SETTINGS_WITH.settingsButton) openSettings();
    },
    onBack: () => {
      if (page) onPageEvent({ type: "back" });
    },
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
      {page && <SettingsPage rows={ROWS} state={page} onEvent={onPageEvent} />}
    </Stage>
  );
}
