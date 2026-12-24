import { useEffect, useMemo, useRef, useState, type ComponentProps, type ComponentType } from "react";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { Stage } from "./components/Stage";
import { isSetting, restMs, startFocus, stepFocus, type FocusEvent, type Surface } from "./focus";
import { isReady } from "./data/pomodoro";
import { useCarThingInput } from "./input";
import { LOOK_PARTS, type LookParts } from "./looks/registry";
import { buddyFor } from "./mascots/buddy";
import { Gallery } from "./mascots/Gallery";
import { Mascot } from "./mascots/Mascot";
import { moodOf } from "./mascots/mood";
import { PET_LINES, sayAbout } from "./mascots/says";
import { BlockDoneOverlay } from "./moments/BlockDoneOverlay";
import { BuddyHome } from "./moments/BuddyHome";
import { CornerBuddy } from "./moments/CornerBuddy";
import { Empty } from "./moments/Empty";
import { Glance } from "./moments/Glance";
import { HoldOverlay } from "./moments/HoldOverlay";
import { alwaysOnDelayMs, dimOpacity } from "./moments/idle";
import { useIdle } from "./moments/useIdle";
import { PcOff } from "./moments/PcOff";
import { Peek, PEEKABLE } from "./moments/Peek";
import { TimerFrame } from "./moments/TimerFrame";
import { useFlash } from "./moments/useFlash";
import { useHold } from "./moments/useHold";
import { VolumeOverlay } from "./moments/VolumeOverlay";
import { loadSettings, saveSettings, SCREENS, type ScreenId } from "./settings";
import { swipeTo } from "./swipe";
import { startPage, stepPage, type PageEvent, type PageState } from "./settings-page/model";
import { applyValues, ROWS, valuesOf } from "./settings-page/rows";
import { SettingsPage } from "./settings-page/SettingsPage";
import type { Actions } from "./state/actions";
import { useStandIn } from "./state/useStandIn";

/**
 * What opens Settings. The owner has not settled this, so it is one place to change:
 * a press of the small settings button, a hold of the dial, or both.
 */
const OPEN_SETTINGS_WITH = { settingsButton: true, dialHold: true };

/** Left alone this long, the buddy on the screens dozes off. Well short of the always-on display. */
const DROWSY_MS = 45_000;
/** How long a line the buddy says stays up. */
const SAY_MS = 4500;
/** How long the buddy leans after the dial turns. */
const LEAN_MS = 400;

/** The screens that show nothing of their own while the PC is off. Their tabs fade then, but not the tab of the screen in front. */
const NEEDS_PC: readonly ScreenId[] = ["now", "stats", "deck"];
/** Every look's tabs, which can also fade some of their labels. */
type LookTabs = ComponentType<ComponentProps<LookParts["Tabs"]> & { dim?: readonly ScreenId[] }>;

/** How long the volume stays on screen after the dial stops turning. */
const VOLUME_SHOWN_MS = 1200;

/** `?moment=vol` keeps one moment on screen, for screenshots and for compare.mjs. */
const forcedMoment = () => new URLSearchParams(location.search).get("moment");

/** `?idle=3` makes the always-on display take over after three seconds, to watch it happen. */
const idleOverride = () => {
  const seconds = Number(new URLSearchParams(location.search).get("idle") ?? "");
  return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : undefined;
};

/** The clock the always-on display shows on a frozen page, as in the prototype. */
const FROZEN_CLOCK = "2:32 PM";
/** The same moment as a date, for the PC-off screen and the Buddy home on a frozen page. */
const FROZEN_AT = new Date(2026, 11, 23, 14, 32);

/** `?settings=1` starts with Settings open, for screenshots. */
const startsOpen = () => new URLSearchParams(location.search).get("settings") === "1";

/**
 * `?focus=2` starts with the third tile or control highlighted (they count from 0), and `?scrub=1`
 * with the track bar selected. With `?freeze=1` they stay, for screenshots.
 */
const startsFocused = () => {
  const url = new URLSearchParams(location.search);
  const index = url.get("focus");
  return { index: index ? Number(index) : null, scrubbing: url.get("scrub") === "1" };
};

/** `?freeze=1` stops the clock, so a screenshot shows the same moment every time. */
const frozen = () => new URLSearchParams(location.search).get("freeze") === "1";

export function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [isFrozen] = useState(frozen);
  const [forced] = useState(forcedMoment);
  const [gallery] = useState(() => new URLSearchParams(location.search).get("gallery") === "mascots");
  const [volumeShown, showVolume] = useFlash(VOLUME_SHOWN_MS);
  // The buddy leans the way the dial last turned, for a moment.
  const [leaning, lean] = useFlash(LEAN_MS);
  const [leanWay, setLeanWay] = useState<"left" | "right">("right");
  const { data, actions: dataActions } = useStandIn(isFrozen);
  // `?moment=done` shows the block-done screen as if the first block had just run out.
  const pomodoro = forced === "done" ? { ...data.pomodoro, current: 1, finished: 0, running: false } : data.pomodoro;
  const blockJustEnded = pomodoro.finished !== undefined;
  // A frozen page is a screenshot of one screen: it never dims and never goes idle.
  const [idleMs] = useState(idleOverride);
  const dim = isFrozen ? 0 : dimOpacity(settings.brightness);
  const [peeking, setPeeking] = useState<number | null>(null);
  const canPeek = (index: number) => {
    const screen = SCREENS[index];
    // With the PC off only the timer has anything to show.
    return screen !== undefined && screen !== settings.screen && PEEKABLE.includes(screen) && (data.pcOn || screen === "pomodoro");
  };
  const peekIndex = peeking ?? (forced === "peek" ? SCREENS.indexOf("stats") : null);
  const peekScreen = peekIndex === null ? undefined : SCREENS[peekIndex];
  // The frame shows a running block from every screen but the Pomodoro screen itself.
  // A frozen page is for a screenshot of one screen alone, so it leaves the frame out.
  const framed = forced === "frame" || (!isFrozen && pomodoro.running && settings.screen !== "pomodoro");
  const show = (screen: ScreenId) => setSettings((now) => ({ ...now, screen }));

  useEffect(() => saveSettings(settings), [settings]);

  const [page, setPage] = useState<PageState | null>(() => (startsOpen() ? startPage(ROWS, valuesOf(settings)) : null));
  // The page as it stands right now, not as it was at the last draw: several dial steps can
  // arrive before the screen redraws, and each must step from the one before it.
  const pageNow = useRef(page);
  const showPage = (next: PageState | null) => {
    pageNow.current = next;
    setPage(next);
  };
  const openSettings = () => showPage(startPage(ROWS, valuesOf(settings)));
  // A row that changes in place moves its value as the dial turns; a row with its own page
  // moves it only on a press. The settings are touched only when a value really changed.
  const onPageEvent = (event: PageEvent) => {
    const before = pageNow.current;
    if (!before) return;
    const result = stepPage(ROWS, before, event);
    if (result.state.values !== before.values) setSettings((now) => applyValues(now, result.state.values));
    showPage(result.close ? null : result.state);
  };

  // The Buddy home: the buddy's own room, over everything. Settings, a block that just ended and
  // the PC being off come first and close it. `?moment=home` holds it open for a screenshot.
  const [home, setHome] = useState(false);
  const homeFits = settings.buddyShows === "on" && !page && !blockJustEnded;
  const homeOpen = homeFits && ((home && data.pcOn) || forced === "home");
  useEffect(() => {
    if (!homeFits || !data.pcOn) setHome(false);
  }, [homeFits, data.pcOn]);

  // The always-on display stays away while Settings or the block-done screen is up, and then there
  // is nothing to wake: the first touch is an ordinary one.
  const canSleep = !page && !blockJustEnded;
  const idle = useIdle(isFrozen ? null : (idleMs ?? alwaysOnDelayMs(settings.alwaysOn)), canSleep);
  const alwaysOnUp = forced === "glance" || forced === "aod" || (idle && canSleep);

  const nothingPlaying = data.media.title.trim() === "";
  // The dial belongs to the screen in front. What each input means there is decided in focus.ts;
  // this only says what is in front and does what comes back.
  const surface: Surface = {
    screen: settings.screen,
    tiles: data.deck.tiles,
    pcOn: data.pcOn,
    hasTrack: !nothingPlaying,
    timerReady: isReady(pomodoro),
    blockEnded: blockJustEnded,
    covered: page !== null || homeOpen || peekScreen !== undefined,
  };
  // A held-only tile runs when its hold is confirmed. It can be held only while the Deck is in
  // front with nothing over it and the tile is where it was. The hold ends when this answer changes.
  const frontFor = (id: string) => {
    const place = data.deck.tiles.findIndex((tile) => tile.id === id && tile.hold);
    const deckInFront = surface.screen === "deck" && surface.pcOn && !surface.covered && !surface.blockEnded && !alwaysOnUp;
    return deckInFront && place >= 0 ? `page ${data.deck.page}, tile ${place}` : null;
  };
  const hold = useHold((id) => dataActions.runHeldTile(id), frontFor);
  // What the dial does with an input is worked out just below.
  const dialNow = useRef<(event: FocusEvent) => void>(() => {});
  const actions = useMemo<Actions>(
    () => ({ ...dataActions, holdStart: hold.startByPointer, holdEnd: hold.end, scrubStart: () => dialNow.current({ type: "tapBar" }) }),
    [dataActions, hold.startByPointer, hold.end],
  );
  const heldTile = data.deck.tiles.find((tile) => tile.id === hold.holding) ?? (forced === "hold" ? [...data.deck.tiles].reverse().find((tile) => tile.hold) : undefined);
  // This press of the dial went to holding a tile. Whatever becomes of the hold, it is then
  // neither a press nor a hold of anything else, such as the screen that came up meanwhile.
  const pressHeldTile = useRef(false);

  const [focus, setFocus] = useState(() => startFocus(surface, startsFocused()));
  // As with the Settings page: several steps can arrive before the screen redraws.
  const focusNow = useRef(focus);
  const dial = (event: FocusEvent) => {
    const { state, result } = stepFocus(surface, focusNow.current, event);
    focusNow.current = state;
    setFocus(state);
    switch (result.do) {
      case "volumeBy":
        actions.volumeBy(result.share);
        showVolume();
        break;
      case "seekBy":
        actions.seekBy(result.seconds);
        break;
      case "togglePlay":
        actions.togglePlay();
        break;
      case "togglePomodoro":
        actions.togglePomodoro();
        break;
      case "adjustMinutes":
        actions.adjustBlockMinutes(result.deltaMin);
        break;
      case "activate":
        ({ toggle: actions.togglePomodoro, skip: actions.skipBlock, reset: actions.resetBlock })[result.control]();
        break;
      case "runTile":
      case "holdStart": {
        const tile = data.deck.tiles[result.index];
        if (!tile) break;
        if (result.do === "runTile") {
          actions.runTile(tile.id);
          break;
        }
        pressHeldTile.current = true;
        hold.startByDial(tile.id);
        break;
      }
      case "holdEnd":
        actions.holdEnd();
        break;
      case "openSettings":
        if (OPEN_SETTINGS_WITH.dialHold) openSettings();
        break;
      case "nothing":
        break;
    }
  };
  dialNow.current = dial;
  // A highlight, or scrubbing, goes when the dial is left alone. Each dial input makes a new state,
  // so each starts the wait again. A frozen page keeps what it was asked to show.
  useEffect(() => {
    const rest = isFrozen ? null : restMs(focus);
    if (rest === null) return;
    const timer = setTimeout(() => dialNow.current({ type: "timeout" }), rest);
    return () => clearTimeout(timer);
  }, [focus, isFrozen]);
  const front = [settings.screen, data.deck.page, surface.pcOn, surface.hasTrack, surface.blockEnded, surface.covered, isSetting(surface)].join();
  const inFront = useRef({ front, count: surface.tiles.length });
  useEffect(() => {
    const before = inFront.current;
    inFront.current = { front, count: surface.tiles.length };
    if (before.front !== front) dialNow.current({ type: "screenChange" });
    else if (before.count !== surface.tiles.length) dialNow.current({ type: "countChanged" });
  }, [front, surface.tiles.length]);

  useCarThingInput({
    onButton: (index) => {
      const screen = SCREENS[index];
      if (!screen) return;
      showPage(null);
      setHome(false);
      show(screen);
    },
    // Holding the button of another screen peeks at it. A screen with nothing to peek at, or
    // the one already up, is treated as a tap when the button comes up. So is any held in the home.
    onPeek: (index) => {
      if (!page && !homeOpen && canPeek(index)) setPeeking(index);
    },
    onPeekEnd: (index) => {
      if (peeking === index) {
        setPeeking(null);
        return;
      }
      const screen = SCREENS[index];
      if (!screen) return;
      showPage(null);
      setHome(false);
      show(screen);
    },
    // While Settings is open the dial belongs to it. In the Buddy home a press only leaves it.
    // Everything else the dial does depends on the screen in front, see focus.ts.
    onTurn: (steps) => {
      if (page) {
        onPageEvent({ type: "turn", steps });
        return;
      }
      dial({ type: "turn", steps });
      // The dial arrives as keys, so the browser would now ring whatever was touched last, which
      // would look like a second highlight.
      if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
      setLeanWay(steps > 0 ? "right" : "left");
      lean();
    },
    onPress: () => {
      if (pressHeldTile.current) return;
      if (page) onPageEvent({ type: "press" });
      else if (homeOpen) setHome(false);
      else dial({ type: "press" });
    },
    onPressDown: () => {
      pressHeldTile.current = false;
      if (!page && !homeOpen) dial({ type: "pressDown" });
    },
    // Always passed on: a hold that is running must end when the dial comes up, whatever is in front.
    onPressUp: () => dial({ type: "pressUp" }),
    onHold: () => {
      // A slow press on a Settings row is still a press.
      if (page) onPageEvent({ type: "hold" });
      else if (!pressHeldTile.current) dial({ type: "hold" });
    },
    onSettingsButton: () => {
      if (page) showPage(null);
      else if (OPEN_SETTINGS_WITH.settingsButton) openSettings();
    },
    onBack: () => {
      if (page) onPageEvent({ type: "back" });
      else if (homeOpen) setHome(false);
      else dial({ type: "back" });
    },
    // A swipe across the screen goes to the next screen, or back to the one before. Not while
    // something is up over the screens: Settings, the buddy home, or a block that just ended.
    onSwipe: (way) => {
      if (page || home || blockJustEnded) return;
      show(swipeTo(SCREENS, settings.screen, way));
    },
  });

  const { Backdrop, NowPlaying, Pomodoro, Stats, Deck } = LOOK_PARTS[settings.look];
  const Tabs: LookTabs = LOOK_PARTS[settings.look].Tabs;
  // The buddy: what it is doing, whether it has dozed off, the hop when it wakes, and what it says.
  const buddyMood = moodOf({ ...data, pomodoro });
  // `?drowsy=2` makes it doze after two seconds, to watch it happen.
  const [drowsyMs] = useState(() => {
    const seconds = Number(new URLSearchParams(location.search).get("drowsy") ?? "");
    return Number.isFinite(seconds) && seconds > 0 ? seconds * 1000 : DROWSY_MS;
  });
  const drowsy = useIdle(isFrozen ? null : drowsyMs, false);
  const [hopping, hop] = useFlash(700);
  const wasDrowsy = useRef(false);
  useEffect(() => {
    if (wasDrowsy.current && !drowsy) hop();
    wasDrowsy.current = drowsy;
  }, [drowsy, hop]);
  const [saying, say] = useFlash(SAY_MS);
  const [line, setLine] = useState<string | null>(null);
  const heard = useRef(data);
  useEffect(() => {
    const next = sayAbout(heard.current, data);
    heard.current = data;
    if (next) {
      setLine(next);
      say();
    }
  }, [data, say]);
  // A tap on the big buddy in its home: it hops and says the next of its friendly lines.
  const pets = useRef(0);
  const pet = () => {
    setLine(PET_LINES[pets.current++ % PET_LINES.length] ?? null);
    say();
    hop();
  };
  const said = forced === "says" ? "5 minutes left" : saying ? line : null;
  // The always-on display is the buddy's home, dimmed, when Buddies is on, and the plain Glance
  // when it is off. `?moment=glance` is always the plain one and `?moment=aod` always the home.
  const alwaysOnHome = alwaysOnUp && forced !== "glance" && (forced === "aod" || settings.buddyShows === "on");
  const homeUp = homeOpen || alwaysOnHome;
  // What the small buddy has to stand out from. Not when something else is up as well: the
  // block-done screen and a peek stay on top of it.
  const volumeUp = (volumeShown && !focus.scrubbing) || forced === "vol";
  const overlay = blockJustEnded || peekScreen ? undefined : volumeUp ? "volume" : heldTile ? "hold" : undefined;
  // In the home the buddy says the volume, in place of the overlay.
  const volumeLine = volumeShown ? `Volume ${Math.round(data.media.volume * 100)}` : null;
  // On a screen with nothing to show, the buddy naps beside the words, unless it is switched off.
  // An empty screen draws its own napping buddy, so the corner one stays away.
  const emptyUp = (settings.screen === "now" && nothingPlaying) || (settings.screen === "deck" && data.deck.tiles.length === 0);
  const napping = settings.buddyShows === "off" ? undefined : <Mascot kind={buddyFor(settings)} state="nap" size={150} still={isFrozen} />;

  // `?gallery=mascots` shows the mascots on their own, for looking at and for screenshots.
  if (gallery) {
    return (
      <Stage settings={settings} frozen={isFrozen}>
        {Backdrop && <Backdrop />}
        <div className="relative row-span-2">
          <Gallery />
        </div>
      </Stage>
    );
  }

  return (
    // The always-on home is black in both modes, so it takes the look's dark colours.
    <Stage settings={alwaysOnHome ? { ...settings, mode: "dark" } : settings} frozen={isFrozen}>
      {/* Behind the home nothing shows, so what can be is not drawn: moving parts cost memory. */}
      {Backdrop && !homeUp && <Backdrop />}
      <Tabs current={settings.screen} onPick={show} dim={data.pcOn ? undefined : NEEDS_PC.filter((screen) => screen !== settings.screen)} />
      <main className={homeUp ? "invisible relative" : "relative"}>
        <ErrorBoundary resetKey={`${settings.screen} ${settings.look}`}>
        {/* With the PC off only the timer still works, so only its screen is left as it is. */}
        {!data.pcOn && settings.screen !== "pomodoro" && <PcOff pc={data.stats.pc} pomodoro={pomodoro} at={isFrozen ? FROZEN_AT : undefined} />}
        {data.pcOn && settings.screen === "now" && !nothingPlaying && <NowPlaying {...data} actions={actions} focus={focus} />}
        {data.pcOn && settings.screen === "now" && nothingPlaying && (
          <Empty title="Nothing playing" line={`Start something on ${data.stats.pc} and it shows up here.`} art={napping} />
        )}
        {(data.pcOn || forced !== "off") && settings.screen === "pomodoro" && <Pomodoro {...data} actions={actions} focus={{ ...focus, setting: isSetting(surface) }} />}
        {!data.pcOn && forced === "off" && settings.screen === "pomodoro" && <PcOff pc={data.stats.pc} pomodoro={pomodoro} at={FROZEN_AT} />}
        {data.pcOn && settings.screen === "stats" && <Stats {...data} actions={actions} />}
        {data.pcOn && settings.screen === "deck" && data.deck.tiles.length > 0 && <Deck {...data} actions={actions} focus={focus} />}
        {data.pcOn && settings.screen === "deck" && data.deck.tiles.length === 0 && (
          <Empty title="No tiles yet" line="Tiles you set up on the PC show up here." art={napping} />
        )}
        </ErrorBoundary>
      </main>
      {settings.buddyShows === "on" && data.pcOn && !page && !homeUp && !emptyUp && !blockJustEnded && (
        <CornerBuddy
          kind={buddyFor(settings)}
          // It looks worried while Sleep or Shut down is being held, whatever else is going on.
          // Left alone for a while with nothing louder going on, it dozes off.
          mood={heldTile ? "hot" : drowsy && buddyMood === "idle" ? "nap" : buddyMood}
          variant={heldTile ? "worried" : undefined}
          still={isFrozen}
          // On the Deck the buddy stands on a tile, and a bubble there would cover the next one.
          says={settings.screen === "deck" ? null : said}
          hop={hopping}
          lean={leaning ? leanWay : undefined}
          under={overlay}
          // A tap opens its home. On the Deck it can stand on a tile, and a tile must always get its own taps.
          onPet={settings.screen === "deck" ? undefined : () => setHome(true)}
        />
      )}
      {framed && !page && <TimerFrame pomodoro={pomodoro} />}
      {peekScreen && peekIndex !== null && !page && <Peek screen={peekScreen} button={peekIndex} data={data} />}
      {volumeUp && !page && !homeUp && <VolumeOverlay media={data.media} />}
      {heldTile && !page && <HoldOverlay label={heldTile.label} icon={heldTile.icon} pc={data.stats.pc} progress={forced === "hold" ? 1 : hold.progress} />}
      {blockJustEnded && !page && <BlockDoneOverlay
          pomodoro={pomodoro}
          actions={actions}
          art={settings.buddyShows === "on" ? <Mascot kind={buddyFor(settings)} state="cheer" size={210} still={isFrozen} /> : undefined}
        />}
      {page && <SettingsPage rows={ROWS} state={page} onEvent={onPageEvent} />}
      {homeUp && (
        <BuddyHome
          kind={buddyFor(settings)}
          mood={!alwaysOnHome && drowsy && buddyMood === "idle" ? "nap" : buddyMood}
          data={{ ...data, pomodoro }}
          still={isFrozen}
          dim={alwaysOnHome}
          at={isFrozen ? FROZEN_AT : undefined}
          says={volumeLine ?? said}
          hop={hopping}
          lean={leaning ? leanWay : undefined}
          onPet={pet}
        />
      )}
      {alwaysOnUp && !alwaysOnHome && (
        <Glance media={data.pcOn ? data.media : { ...data.media, title: "", playing: false }} pomodoro={pomodoro} clock={isFrozen ? FROZEN_CLOCK : undefined} />
      )}
      {dim > 0 && <div aria-hidden data-dim className="pointer-events-none absolute inset-0 z-50 bg-black" style={{ opacity: dim }} />}
    </Stage>
  );
}
