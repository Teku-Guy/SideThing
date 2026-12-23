import { useEffect, useState } from "react";
import { Stage } from "./components/Stage";
import { SAMPLE } from "./data/sample";
import { LOOK_PARTS } from "./looks/registry";
import { loadSettings, saveSettings, SCREENS, type ScreenId } from "./settings";

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const show = (screen: ScreenId) => setSettings((now) => ({ ...now, screen }));

  useEffect(() => saveSettings(settings), [settings]);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.altKey || event.metaKey) return;
      const screen = SCREENS[Number(event.key) - 1];
      if (screen) show(screen);
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, []);

  const { Tabs, NowPlaying, Pomodoro, Stats, Deck } = LOOK_PARTS[settings.look];

  return (
    <Stage settings={settings}>
      <Tabs current={settings.screen} onPick={show} />
      <main className="relative">
        {settings.screen === "now" && <NowPlaying media={SAMPLE.media} />}
        {settings.screen === "pomodoro" && <Pomodoro pomodoro={SAMPLE.pomodoro} media={SAMPLE.media} />}
        {settings.screen === "stats" && <Stats stats={SAMPLE.stats} media={SAMPLE.media} />}
        {settings.screen === "deck" && <Deck deck={SAMPLE.deck} media={SAMPLE.media} />}
      </main>
    </Stage>
  );
}
