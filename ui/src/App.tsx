import { useEffect, useMemo, useRef, useState } from "react";
import { Body } from "./app/Body";
import { canSleep, frontOf, layersOf, type FrontInput } from "./app/layers";
import { Part } from "./app/Part";
import { PlayNote } from "./app/PlayNote";
import { readSwitches, withSwitches } from "./app/urlSwitches";
import { useBuddy } from "./app/useBuddy";
import { useDial } from "./app/useDial";
import { useSettingsPage } from "./app/useSettingsPage";
import { KeyProbe } from "./components/KeyProbe";
import { awayLine, volumeLabel } from "./components/lines";
import { Stage } from "./components/Stage";
import { useReaction } from "./mascots/useReaction";
import { hasTrack } from "./data/media";
import { isReady, sessionOver } from "./data/pomodoro";
import { linkOf } from "./data/words";
import { useCarThingInput } from "./input";
import type { LookId } from "./looks/ids";
import { LOOK_PARTS } from "./looks/registry";
import { buddyFor } from "./mascots/buddy";
import { Gallery } from "./mascots/Gallery";
import { Mascot } from "./mascots/Mascot";
import { BlockDoneOverlay } from "./moments/BlockDoneOverlay";
import { BuddyHome } from "./moments/BuddyHome";
import { CornerBuddy, LEAVE_MS } from "./moments/CornerBuddy";
import { Glance } from "./moments/Glance";
import { HoldOverlay } from "./moments/HoldOverlay";
import { Fade } from "./moments/Fade";
import { alwaysOnDelayMs, dimOpacity } from "./moments/idle";
import { Peek, PEEKABLE } from "./moments/Peek";
import { TimerFrame } from "./moments/TimerFrame";
import { useFlash } from "./moments/useFlash";
import { useIdle } from "./moments/useIdle";
import { VolumeOverlay } from "./moments/VolumeOverlay";
import { SCREENS, type ScreenId } from "./settings";
import { pageBrightness, ROWS } from "./settings-page/rows";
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
/** How long Stats says that a press of the dial played or paused the music. */
const PLAY_NOTE_MS = 1200;
/** These looks show the music on their Stats anyway, so there it needs no saying. */
const MUSIC_ON_STATS: readonly LookId[] = ["green-room", "mono", "bento"];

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
  const { data: given, actions: dataActions, undo } = useStandIn(frozen);
  const data = useMemo(() => withSwitches(given, url.data), [given, url]);
  // `?moment=done` shows the block-done screen as if the first block had just run out.
  const pomodoro = moment === "done" ? { ...data.pomodoro, current: 1, finished: 0, running: false } : data.pomodoro;
  // One short answer to what just happened: a track change, a tile finishing, a GPU getting hot.
  const react = useReaction(data);
  const buddy = useBuddy({ data, pomodoro, frozen, drowsyMs: url.drowsyMs, keepSaying: moment === "says" });
  const [volumeTurned, showVolume] = useFlash(VOLUME_SHOWN_MS);
  const [playToggled, showPlayNote] = useFlash(PLAY_NOTE_MS);
  const [home, setHome] = useState(false);
  const [peeking, setPeeking] = useState<number | null>(null);
  const peekIndex = peeking ?? (moment === "peek" ? SCREENS.indexOf("stats") : null);
  const peekScreen = peekIndex === null ? undefined : SCREENS[peekIndex];

  // The PC going off: the buddy stays a few seconds to say goodbye. Set while drawing, because an
  // effect would take the buddy away first and lose its place.
  const [seenOn, setSeenOn] = useState(data.pcOn);
  const [leaving, setLeaving] = useState(false);
  if (seenOn !== data.pcOn) {
    setSeenOn(data.pcOn);
    setLeaving(seenOn && !data.pcOn && !frozen);
  }
  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(false), LEAVE_MS);
    return () => clearTimeout(timer);
  }, [leaving]);
  // A block that ended in an empty room: after the always-on display's wait, the notice lets it take over.
  const blockEnded = pomodoro.finished !== undefined;
  const restMs = frozen ? null : (url.idleMs ?? alwaysOnDelayMs(settings.alwaysOn));
  const [doneRested, setDoneRested] = useState(false);
  useEffect(() => {
    setDoneRested(false);
    if (!blockEnded || restMs === null) return;
    const timer = setTimeout(() => setDoneRested(true), restMs);
    return () => clearTimeout(timer);
  }, [blockEnded, restMs]);
  // While a work block runs the buddy keeps its moves small.
  const calm = pomodoro.running && pomodoro.blocks[pomodoro.current]?.kind !== "break";
  const up = {
    leaving,
    doneRested,
    moment,
    pcOn: data.pcOn,
    buddies: settings.buddyShows === "on",
    settingsOpen: page !== null,
    homeWanted: home,
    blockEnded,
    peeking: peekScreen !== undefined,
  };
  // While it may not sleep there is nothing to wake: the first touch is an ordinary one.
  // A frozen page is a picture of one screen: it never dims and never goes idle.
  const idle = useIdle(frozen ? null : (url.idleMs ?? alwaysOnDelayMs(settings.alwaysOn)), canSleep(up));
  // Settings never dims below 30%, so the Brightness row can always be read while it is set.
  const dim = frozen ? 0 : dimOpacity(page ? pageBrightness(settings.brightness) : settings.brightness);
  const frontInput: FrontInput = { ...up, idle };
  const front = frontOf(frontInput);
  // Settings, a block that just ended and the PC going off close the home for good.
  useEffect(() => {
    if (!front.homeFits || !data.pcOn) setHome(false);
  }, [front.homeFits, data.pcOn]);
  // A block that ends shows over Settings, which closes and keeps what a row was changed to.
  const { close: closeSettings } = settingsPage;
  useEffect(() => {
    if (up.blockEnded) closeSettings();
    // Only as it ends: after that Settings cannot open without putting the notice away.
  }, [up.blockEnded]);
  // What was touched last must not get the browser's ring from the key that wakes the screen.
  useEffect(() => {
    if (front.alwaysOn && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [front.alwaysOn]);

  const track = hasTrack(data.media);
  const dial = useDial({
    surface: {
      screen: settings.screen,
      tiles: data.deck.tiles,
      pcOn: data.pcOn,
      hasTrack: track,
      timerReady: isReady(pomodoro),
      blockEnded: up.blockEnded,
      sessionOver: sessionOver(pomodoro),
      undoable: undo !== null,
      covered: front.covered,
    },
    deck: data.deck,
    front: [settings.screen, data.pcOn, up.settingsOpen, front.home, up.peeking, up.blockEnded, front.alwaysOn].join(),
    asleep: front.alwaysOn,
    undo,
    frozen,
    start: url.focus,
    dataActions,
    onVolume: showVolume,
    onPlayToggled: showPlayNote,
    onOpenSettings: () => OPEN_SETTINGS_WITH.dialHold && openSettings(),
  });
  const { actions, focus } = dial;
  const heldTile = data.deck.tiles.find((tile) => tile.id === dial.held.id) ?? (moment === "hold" ? data.deck.tiles.filter((tile) => tile.hold).at(-1) : undefined);

  const layers = layersOf({
    ...frontInput,
    screen: settings.screen,
    link: linkOf(data),
    frozen,
    hasTrack: track,
    tileCount: data.deck.tiles.length,
    timerRunning: pomodoro.running,
    scrubbing: focus.scrubbing,
    volumeTurned,
    holding: heldTile !== undefined,
  });

  /**
   * Puts the block-done screen away for something else. The next block stays ready. In the first
   * moment the input was meant for what was there before, so the notice stays: it was not seen yet.
   */
  const leaveBlockDone = () => {
    if (up.blockEnded && !dial.doneTooSoon()) actions.dismissBlockDone();
  };
  function openSettings() {
    if (up.blockEnded && dial.doneTooSoon()) return;
    leaveBlockDone();
    settingsPage.open();
  }
  /** A top button: whatever can be left is left for its screen. */
  const goTo = (index: number) => {
    const screen = SCREENS[index];
    if (!screen) return;
    leaveBlockDone();
    settingsPage.close();
    setHome(false);
    show(screen);
  };
  const canPeek = (index: number) => {
    const screen = SCREENS[index];
    // With the PC off only the timer has anything to show.
    return screen !== undefined && screen !== settings.screen && PEEKABLE.includes(screen) && (data.pcOn || screen === "pomodoro");
  };
  // The button whose hold closed the block-done screen: letting it go does nothing more.
  const spentButton = useRef<number | null>(null);
  useCarThingInput({
    onButton: goTo,
    // Holding the button of another screen peeks at it. A screen with nothing to peek at, or
    // the one already up, is treated as a tap when the button comes up. So is any held in the home.
    // Over the block-done screen it only closes that: a peek would be behind it.
    onPeek: (index) => {
      spentButton.current = up.blockEnded ? index : null;
      if (up.blockEnded) leaveBlockDone();
      else if (!page && !front.home && canPeek(index)) setPeeking(index);
    },
    onPeekEnd: (index, dropped) => {
      if (peeking === index) setPeeking(null);
      else if (spentButton.current !== index && !dropped) goTo(index);
      spentButton.current = null;
    },
    // While a peek is up only letting go, Settings and the other buttons do anything.
    // While Settings is open the dial belongs to it. In the Buddy home a press only leaves it.
    // Everything else the dial does depends on the screen in front, see focus.ts.
    onTurn: (steps) => {
      if (page) return settingsPage.onEvent({ type: "turn", steps });
      // Nor may a highlight move behind the card of a hold.
      if (up.peeking || dial.held.id) return;
      dial.turn(steps);
      buddy.leanWith(steps);
    },
    onPress: () => {
      if (dial.isSpent()) return;
      if (page) settingsPage.onEvent({ type: "press" });
      else if (up.peeking || dial.isDouble()) return;
      else if (front.home) {
        setHome(false);
        dial.pressMoved();
      } else dial.press();
    },
    onPressDown: () => dial.pressDown(!page && !front.home && !up.peeking),
    // Always passed on: a hold that is running must end when the dial comes up, whatever is in front.
    onPressUp: dial.pressUp,
    onHold: () => {
      if (dial.isSpent()) return;
      // A slow press on a Settings row is still a press.
      if (page) settingsPage.onEvent({ type: "hold" });
      else dial.longPress();
    },
    onSettingsButton: () => {
      if (page) settingsPage.close();
      else if (OPEN_SETTINGS_WITH.settingsButton) openSettings();
    },
    onBack: () => {
      if (page) settingsPage.onEvent({ type: "back" });
      else if (front.home) setHome(false);
      else if (!up.peeking) dial.back();
    },
    // To the next screen, or back to the one before. Not while something is up over the screens.
    onSwipe: (way) => {
      if (!page && !front.home && !up.blockEnded && !up.peeking) show(swipeTo(SCREENS, settings.screen, way));
    },
  });

  const { Backdrop, Tabs } = LOOK_PARTS[settings.look];
  const kind = buddyFor(settings);
  const at = frozen ? FROZEN_AT : undefined;
  const { look } = settings;
  // The parts that can be missing are always named: Body compares what a screen has read by its name.
  const screenGiven = { ...data, link: data.link, linkReason: data.linkReason, staleSec: data.staleSec, open: show, actions, focus };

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
      {Backdrop && !layers.home && (
        <Part look={look}>
          <Backdrop />
        </Part>
      )}
      <Part look={look}>
        <Tabs current={settings.screen} onPick={show} onSettings={openSettings} dim={data.pcOn ? undefined : NEEDS_PC.filter((screen) => screen !== settings.screen)} />
      </Part>
      {/* Its row is named, so it stays there when the tabs are missing. */}
      <main className={`relative row-start-2 ${layers.home ? "invisible" : ""}`}>
        <Body kind={layers.body} settings={settings} frozen={frozen} at={moment === "off" ? FROZEN_AT : at} screen={screenGiven} />
      </main>
      {layers.buddy && (
        <Part look={look}>
          <CornerBuddy
            kind={kind}
            react={react}
            // It looks worried while Sleep or Shut down is being held, whatever else is going on.
            mood={heldTile ? "hot" : buddy.mood}
            variant={heldTile ? "worried" : undefined}
            still={frozen}
            // On the Deck the buddy stands on a tile, and a bubble there would cover the next one.
            says={settings.screen === "deck" && data.pcOn ? null : buddy.says}
            calm={calm}
            leaving={leaving}
            hop={buddy.hops}
            lean={buddy.lean}
            under={layers.buddyUnder}
            // A tap opens its home. On the Deck it can stand on a tile, and a tile must always get its own taps.
            onPet={settings.screen === "deck" || up.peeking || leaving ? undefined : () => setHome(true)}
          />
        </Part>
      )}
      {layers.frame && (
        <Part look={look}>
          <TimerFrame pomodoro={pomodoro} />
        </Part>
      )}
      {/* The small overlays fade out: Fade keeps what was last drawn for a moment after it is let go. */}
      <Part look={look}>
        <Fade show={Boolean(layers.peek && peekScreen && peekIndex !== null)}>
          {/* Takes every touch, so none reaches the screen behind the card. */}
          <div aria-hidden data-peek-catcher className="absolute inset-0 z-20" />
          {peekScreen && peekIndex !== null && <Peek screen={peekScreen} button={peekIndex} data={data} />}
        </Fade>
      </Part>
      <Part look={look}>
        <Fade show={Boolean(layers.volume)}>
          {/* The dial is still the volume while the block-done screen is up, so it shows above it. */}
          <div className={layers.blockDone ? "pointer-events-none absolute inset-0 z-[31]" : "contents"}>
            <VolumeOverlay media={data.media} />
          </div>
        </Fade>
      </Part>
      {playToggled && settings.screen === "stats" && !MUSIC_ON_STATS.includes(look) && layers.body === "screen" && !front.covered && !up.blockEnded && (
        <Part look={look}>
          <PlayNote media={data.media} />
        </Part>
      )}
      <Part look={look}>
        <Fade show={Boolean(layers.hold && heldTile)}>
          {heldTile && <HoldOverlay label={heldTile.label} icon={heldTile.icon} pc={data.stats.pc} progress={moment === "hold" ? 1 : dial.held.progress} />}
        </Fade>
      </Part>
      {layers.blockDone && (
        <Part look={look} fills>
          <div className="contents" {...dial.blockDoneGuard}>
            <BlockDoneOverlay
              pomodoro={pomodoro}
              actions={actions}
              art={up.buddies ? <Mascot kind={kind} state="cheer" size={210} still={frozen} /> : undefined}
              says={up.buddies ? buddy.says : null}
            />
          </div>
        </Part>
      )}
      <Part look={look} fills>
        {/* Always mounted: with no page it draws nothing, and it fades out when one closes. */}
        <SettingsPage rows={ROWS} state={page} onEvent={settingsPage.onEvent} />
      </Part>
      {layers.home && (
        <Part look={look} fills>
          <BuddyHome
            kind={kind}
            calm={calm}
            react={react}
            mood={buddy.mood}
            data={{ ...data, pomodoro }}
            still={frozen}
            dim={layers.home === "dimmed"}
            at={at}
            // The volume is said here, in place of the overlay.
            says={volumeTurned ? volumeLabel(data.media) : buddy.says}
            hop={buddy.hops}
            lean={buddy.lean}
            onPet={buddy.pet}
          />
        </Part>
      )}
      {layers.glance && (
        <Part look={look} fills>
          <Glance media={data.pcOn ? data.media : { ...data.media, title: "", playing: false }} pomodoro={pomodoro} clock={frozen ? FROZEN_CLOCK : undefined} away={awayLine(data, data.stats.pc)} />
        </Part>
      )}
      {/* Not over the always-on display, which is dim as it is: darker still, it could not be read. */}
      {dim > 0 && !front.alwaysOn && <div aria-hidden data-dim className="pointer-events-none absolute inset-0 z-50 bg-black" style={{ opacity: dim }} />}
      <KeyProbe />
    </Stage>
  );
}
