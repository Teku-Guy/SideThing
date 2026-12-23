import { useEffect, useState } from "react";
import { Stage } from "./components/Stage";
import { Tabs } from "./components/Tabs";
import { SAMPLE } from "./data/sample";
import { DeckScreen } from "./screens/Deck";
import { NowPlayingScreen } from "./screens/NowPlaying";
import { PomodoroScreen } from "./screens/Pomodoro";
import { StatsScreen } from "./screens/Stats";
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

  return (
    <Stage settings={settings}>
      <Tabs current={settings.screen} onPick={show} />
      <main className="relative">
        {settings.screen === "now" && <NowPlayingScreen media={SAMPLE.media} />}
        {settings.screen === "pomodoro" && <PomodoroScreen pomodoro={SAMPLE.pomodoro} media={SAMPLE.media} />}
        {settings.screen === "stats" && <StatsScreen stats={SAMPLE.stats} media={SAMPLE.media} />}
        {settings.screen === "deck" && <DeckScreen deck={SAMPLE.deck} media={SAMPLE.media} />}
      </main>
    </Stage>
  );
}
