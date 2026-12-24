import { useEffect, useState } from "react";
import { Body } from "./app/Body";
import { canSleep, frontOf, layersOf, type FrontInput } from "./app/layers";
import { readSwitches } from "./app/urlSwitches";
import { useBuddy } from "./app/useBuddy";
import { useDial } from "./app/useDial";
import { useSettingsPage } from "./app/useSettingsPage";
import { KeyProbe } from "./components/KeyProbe";
import { Stage } from "./components/Stage";
import { useReaction } from "./mascots/useReaction";
import { hasTrack } from "./data/media";
import { isReady } from "./data/pomodoro";
import { useCarThingInput } from "./input";
import { LOOK_PARTS } from "./looks/registry";
import { buddyFor } from "./mascots/buddy";
import { Gallery } from "./mascots/Gallery";
import { Mascot } from "./mascots/Mascot";
import { BlockDoneOverlay } from "./moments/BlockDoneOverlay";
import { BuddyHome } from "./moments/BuddyHome";
import { CornerBuddy } from "./moments/CornerBuddy";
import { Glance } from "./moments/Glance";
import { HoldOverlay } from "./moments/HoldOverlay";
import { alwaysOnDelayMs, dimOpacity } from "./moments/idle";
import { Peek, PEEKABLE } from "./moments/Peek";
import { TimerFrame } from "./moments/TimerFrame";
import { useFlash } from "./moments/useFlash";
import { useIdle } from "./moments/useIdle";
import { VolumeOverlay } from "./moments/VolumeOverlay";
import { SCREENS, type ScreenId } from "./settings";
import { ROWS } from "./settings-page/rows";
import { SettingsPage } from "./settings-page/SettingsPage";
import { useStandIn } from "./state/useStandIn";
import { swipeTo } from "./swipe";

/**
 * What opens Settings besides the gear in the tab bar. The owner has not settled this, so it is one
 * place to change: a press of the small settings button, a hold of the dial, or both.
 */
const OPEN_SETTINGS_WITH = { settingsButton: true, dialHold: true };

/** The screens that show nothing of their own while the PC is off. Their tabs fade then, but not the tab of the screen in front. */
const NEEDS_PC: readonly ScreenId[] = ["now", "stats", "deck"];

/** How long the volume stays on screen after the dial stops turning. */
const VOLUME_SHOWN_MS = 1200;

/** The clock the always-on display shows on a frozen page, as in the prototype. */
const FROZEN_CLOCK = "2:32 PM";
/** The same moment as a date, for the PC-off screen and the Buddy home on a frozen page. */
const FROZEN_AT = new Date(2026, 11, 23, 14, 32);

/**
 * Puts the app together: the data, the inputs, and what is drawn over what. The decisions are in
 * `app/`: what is up in layers.ts, the dial in useDial.ts, the buddy in useBuddy.ts.
 */
export function App() {
  const [url] = useState(() => readSwitches(location.search));
  const { moment, frozen } = url;
  const { settings, page, show, ...settingsPage } = useSettingsPage(url.settingsOpen);
  const { data, actions: dataActions } = useStandIn(frozen);
  // `?moment=done` shows the block-done screen as if the first block had just run out.
  const pomodoro = moment === "done" ? { ...data.pomodoro, current: 1, finished: 0, running: false } : data.pomodoro;
  // One short answer to what just happened: a track change, a tile finishing, a GPU getting hot.
  const react = useReaction(data);
  const buddy = useBuddy({ data, pomodoro, frozen, drowsyMs: url.drowsyMs, keepSaying: moment === "says" });
  const [volumeTurned, showVolume] = useFlash(VOLUME_SHOWN_MS);
  const [home, setHome] = useState(false);
  const [peeking, setPeeking] = useState<number | null>(null);
  const peekIndex = peeking ?? (moment === "peek" ? SCREENS.indexOf("stats") : null);
  const peekScreen = peekIndex === null ? undefined : SCREENS[peekIndex];

  const up = {
    moment,
    pcOn: data.pcOn,
    buddies: settings.buddyShows === "on",
    settingsOpen: page !== null,
    homeWanted: home,
    blockEnded: pomodoro.finished !== undefined,
    peeking: peekScreen !== undefined,
  };
  // While it may not sleep there is nothing to wake: the first touch is an ordinary one.
  // A frozen page is a picture of one screen: it never dims and never goes idle.
  const idle = useIdle(frozen ? null : (url.idleMs ?? alwaysOnDelayMs(settings.alwaysOn)), canSleep(up));
  const dim = frozen ? 0 : dimOpacity(settings.brightness);
  const frontInput: FrontInput = { ...up, idle };
  const front = frontOf(frontInput);
  // Settings, a block that just ended and the PC going off close the home for good.
  useEffect(() => {
    if (!front.homeFits || !data.pcOn) setHome(false);
  }, [front.homeFits, data.pcOn]);

  const track = hasTrack(data.media);
  const dial = useDial({
    surface: {
      screen: settings.screen,
      tiles: data.deck.tiles,
      pcOn: data.pcOn,
      hasTrack: track,
      timerReady: isReady(pomodoro),
      blockEnded: up.blockEnded,
      covered: front.covered,
    },
    deck: data.deck,
    asleep: front.alwaysOn,
    blockDone: up.blockEnded && !page,
    frozen,
    start: url.focus,
    dataActions,
    onVolume: showVolume,
    onOpenSettings: () => OPEN_SETTINGS_WITH.dialHold && settingsPage.open(),
  });
  const { actions, focus } = dial;
  const heldTile = data.deck.tiles.find((tile) => tile.id === dial.held.id) ?? (moment === "hold" ? data.deck.tiles.filter((tile) => tile.hold).at(-1) : undefined);

  const layers = layersOf({
    ...frontInput,
    screen: settings.screen,
    frozen,
    hasTrack: track,
    tileCount: data.deck.tiles.length,
    timerRunning: pomodoro.running,
    scrubbing: focus.scrubbing,
    volumeTurned,
    holding: heldTile !== undefined,
  });

  /** A top button: whatever can be left is left for its screen. */
  const goTo = (index: number) => {
    const screen = SCREENS[index];
    if (!screen) return;
    settingsPage.close();
    setHome(false);
    show(screen);
  };
  const canPeek = (index: number) => {
    const screen = SCREENS[index];
    // With the PC off only the timer has anything to show.
    return screen !== undefined && screen !== settings.screen && PEEKABLE.includes(screen) && (data.pcOn || screen === "pomodoro");
  };
  useCarThingInput({
    onButton: goTo,
    // Holding the button of another screen peeks at it. A screen with nothing to peek at, or
    // the one already up, is treated as a tap when the button comes up. So is any held in the home.
    onPeek: (index) => {
      if (!page && !front.home && canPeek(index)) setPeeking(index);
    },
    onPeekEnd: (index) => {
      if (peeking === index) setPeeking(null);
      else goTo(index);
    },
    // While Settings is open the dial belongs to it. In the Buddy home a press only leaves it.
    // Everything else the dial does depends on the screen in front, see focus.ts.
    onTurn: (steps) => {
      if (page) return settingsPage.onEvent({ type: "turn", steps });
      dial.turn(steps);
      // The dial arrives as keys, so the browser would now ring whatever was touched last, which
      // would look like a second highlight.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      buddy.leanWith(steps);
    },
    onPress: () => {
      if (dial.isSpent()) return;
      if (page) settingsPage.onEvent({ type: "press" });
      else if (front.home) setHome(false);
      else dial.press();
    },
    onPressDown: () => dial.pressDown(!page && !front.home),
    // Always passed on: a hold that is running must end when the dial comes up, whatever is in front.
    onPressUp: dial.pressUp,
    onHold: () => {
      // A slow press on a Settings row is still a press.
      if (page) settingsPage.onEvent({ type: "hold" });
      else if (!dial.isSpent()) dial.longPress();
    },
    onSettingsButton: () => {
      if (page) settingsPage.close();
      else if (OPEN_SETTINGS_WITH.settingsButton) settingsPage.open();
    },
    onBack: () => {
      if (page) settingsPage.onEvent({ type: "back" });
      else if (front.home) setHome(false);
      else dial.back();
    },
    // To the next screen, or back to the one before. Not while something is up over the screens.
    onSwipe: (way) => {
      if (!page && !front.home && !up.blockEnded) show(swipeTo(SCREENS, settings.screen, way));
    },
  });

  const { Backdrop, Tabs } = LOOK_PARTS[settings.look];
  const kind = buddyFor(settings);
  const at = frozen ? FROZEN_AT : undefined;

  if (url.gallery) {
    return (
      <Stage settings={settings} frozen={frozen}>
        {Backdrop && <Backdrop />}
        <div className="relative row-span-2">
          <Gallery />
        </div>
      </Stage>
    );
  }

  return (
    // The always-on home is black in both modes, so it takes the look's dark colours. Glance sees to its own.
    <Stage settings={layers.home === "dimmed" ? { ...settings, mode: "dark" } : settings} frozen={frozen}>
      {/* Behind the home nothing shows, so what can be is not drawn: moving parts cost memory. */}
      {Backdrop && !layers.home && <Backdrop />}
      <Tabs current={settings.screen} onPick={show} onSettings={settingsPage.open} dim={data.pcOn ? undefined : NEEDS_PC.filter((screen) => screen !== settings.screen)} />
      <main className={layers.home ? "invisible relative" : "relative"}>
        <Body kind={layers.body} settings={settings} frozen={frozen} at={moment === "off" ? FROZEN_AT : at} screen={{ ...data, open: show, actions, focus }} />
      </main>
      {layers.buddy && (
        <CornerBuddy
          kind={kind}
          react={react}
          // It looks worried while Sleep or Shut down is being held, whatever else is going on.
          mood={heldTile ? "hot" : buddy.mood}
          variant={heldTile ? "worried" : undefined}
          still={frozen}
          // On the Deck the buddy stands on a tile, and a bubble there would cover the next one.
          says={settings.screen === "deck" ? null : buddy.says}
          hop={buddy.hops}
          lean={buddy.lean}
          under={layers.buddyUnder}
          // A tap opens its home. On the Deck it can stand on a tile, and a tile must always get its own taps.
          onPet={settings.screen === "deck" ? undefined : () => setHome(true)}
        />
      )}
      {layers.frame && <TimerFrame pomodoro={pomodoro} />}
      {layers.peek && peekScreen && peekIndex !== null && <Peek screen={peekScreen} button={peekIndex} data={data} />}
      {layers.volume && (
        // The dial is still the volume while the block-done screen is up, so it shows above it.
        <div className={layers.blockDone ? "pointer-events-none absolute inset-0 z-[31]" : "contents"}>
          <VolumeOverlay media={data.media} />
        </div>
      )}
      {layers.hold && heldTile && <HoldOverlay label={heldTile.label} icon={heldTile.icon} pc={data.stats.pc} progress={moment === "hold" ? 1 : dial.held.progress} />}
      {layers.blockDone && (
        <div className="contents" {...dial.blockDoneGuard}>
          <BlockDoneOverlay
            pomodoro={pomodoro}
            actions={actions}
            art={up.buddies ? <Mascot kind={kind} state="cheer" size={210} still={frozen} /> : undefined}
            says={up.buddies ? buddy.says : null}
          />
        </div>
      )}
      {/* Always mounted: with no page it draws nothing, and it fades out when one closes. */}
      <SettingsPage rows={ROWS} state={page} onEvent={settingsPage.onEvent} />
      {layers.home && (
        <BuddyHome
          kind={kind}
          react={react}
          mood={buddy.mood}
          data={{ ...data, pomodoro }}
          still={frozen}
          dim={layers.home === "dimmed"}
          at={at}
          // The volume is said here, in place of the overlay.
          says={volumeTurned ? `Volume ${Math.round(data.media.volume * 100)}` : buddy.says}
          hop={buddy.hops}
          lean={buddy.lean}
          onPet={buddy.pet}
        />
      )}
      {layers.glance && (
        <Glance media={data.pcOn ? data.media : { ...data.media, title: "", playing: false }} pomodoro={pomodoro} clock={frozen ? FROZEN_CLOCK : undefined} />
      )}
      {dim > 0 && <div aria-hidden data-dim className="pointer-events-none absolute inset-0 z-50 bg-black" style={{ opacity: dim }} />}
      <KeyProbe />
    </Stage>
  );
}
