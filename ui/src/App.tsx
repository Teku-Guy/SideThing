import { useEffect, useMemo, useRef, useState } from "react";
import { Body } from "./app/Body";
import { canSleep, frontOf, layersOf, type FrontInput, type Layers } from "./app/layers";
import { Part } from "./app/Part";
import { PlayNote } from "./app/PlayNote";
import { readSwitches, withSwitches } from "./app/urlSwitches";
import { useBuddy } from "./app/useBuddy";
import { useDial } from "./app/useDial";
import { useNow } from "./app/useNow";
import { useSettingsPage } from "./app/useSettingsPage";
import { KeyProbe } from "./components/KeyProbe";
import { awayLine, volumeLabel } from "./components/lines";
import { Stage } from "./components/Stage";
import { useReaction } from "./mascots/useReaction";
import { atTimeOfDay, wallClock } from "./data/clock";
import { useCoverTint } from "./app/useCoverTint";
import { coverUrl, hasTrack } from "./data/media";
import { inSession, timerNotice } from "./data/pomodoro";
import { linkOf } from "./data/words";
import { useCarThingInput } from "./input";
import type { LookId } from "./looks/ids";
import { LOOK_PARTS } from "./looks/registry";
import { buddyFor } from "./mascots/buddy";
import { Gallery } from "./mascots/Gallery";
import { Mascot } from "./mascots/Mascot";
import { BuddyHome } from "./moments/BuddyHome";
import { CornerBuddy, LEAVE_MS } from "./moments/CornerBuddy";
import { Glance } from "./moments/Glance";
import { HoldOverlay } from "./moments/HoldOverlay";
import { Fade } from "./moments/Fade";
import { alwaysOnDelayMs, dimOpacity } from "./moments/idle";
import { Peek, PEEKABLE } from "./moments/Peek";
import { PairQuestion, type PairChoice } from "./moments/PairQuestion";
import { StopQuestion } from "./moments/StopQuestion";
import { SummaryNotice } from "./moments/SummaryNotice";
import { TimerFrame } from "./moments/TimerFrame";
import { TurnNotice } from "./moments/TurnNotice";
import { useFlash } from "./moments/useFlash";
import { useIdle } from "./moments/useIdle";
import { VolumeOverlay } from "./moments/VolumeOverlay";
import { SCREENS, type ScreenId } from "./settings";
import { pageBrightness, ROWS } from "./settings-page/rows";
import { SettingsPage } from "./settings-page/SettingsPage";
import { FROZEN_READING } from "./state/standinClock";
import { useData } from "./state/useData";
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

/** The last swipe between screens: which way, where to, and what it left. */
interface Slid {
  way: "left" | "right" | null;
  to: ScreenId | null;
  from: ScreenId | null;
  fromKind: Layers["body"];
  turn: number;
}
/** How long the screen that was left is kept for its slide. A little longer than the slide in motion.css. */
const SLIDE_OUT_MS = 320;

/** A prompt that is still up this long after a yes was not taken by the core. */
const PAIR_STUCK_MS = 3000;

/** The time of the frozen page, which `?moment=off` shows on the PC-off screen whether the page is frozen or not. */
const FROZEN_NOW = wallClock(FROZEN_READING);

/**
 * Puts the app together: the data, the inputs, and what is drawn over what. The decisions are in
 * `app/`: what is up in layers.ts, the dial in useDial.ts, the buddy in useBuddy.ts.
 */
export function App() {
  const [url] = useState(() => readSwitches(location.search, location.host));
  const { moment, frozen } = url;
  const { settings, page, show, ...settingsPage } = useSettingsPage(url.settingsOpen);
  const { data: given, actions: dataActions, undo, pairing, answerPair } = useData(frozen, url.clock, url.core);
  const switched = useMemo(() => withSwitches(given, url.data), [given, url]);
  // The one answer to "what time is it", for every clock, date, greeting and end time. Undefined when the data says no time.
  const now = useNow(switched.clock, frozen);
  const data = useMemo(() => atTimeOfDay(switched, now), [switched, now]);
  const { pomodoro } = data;
  const notice = timerNotice(pomodoro);
  // One short answer to what just happened: a track change, a tile finishing, a GPU getting hot.
  const react = useReaction(data);
  const buddy = useBuddy({ data, frozen, drowsyMs: url.drowsyMs, keepSaying: moment === "says" });
  const [volumeTurned, showVolume] = useFlash(VOLUME_SHOWN_MS);
  const [playToggled, showPlayNote] = useFlash(PLAY_NOTE_MS);
  const [home, setHome] = useState(false);
  // The last swipe: the screen it led to slides in from that side (motion.css). A button changes the screen at once.
  const [slid, setSlid] = useState<Slid>({ way: null, to: null, from: null, fromKind: null, turn: 0 });
  // The screen that was left is drawn once more while it slides away, and then no longer.
  const [slidingOut, setSlidingOut] = useState(false);
  useEffect(() => {
    if (!slid.way) return;
    setSlidingOut(true);
    const timer = setTimeout(() => setSlidingOut(false), SLIDE_OUT_MS);
    return () => clearTimeout(timer);
  }, [slid.way, slid.turn]);
  // Leaving that screen any other way forgets the swipe, or coming back by a button would slide too.
  useEffect(() => {
    if (slid.way && slid.to !== settings.screen) setSlid((last) => ({ ...last, way: null, to: null, from: null, fromKind: null }));
  }, [slid, settings.screen]);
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
  // While a work phase runs the buddy keeps its moves small.
  const calm = pomodoro.state === "running" && pomodoro.phase === "work";
  const up = {
    leaving,
    moment,
    pcOn: data.pcOn,
    buddies: settings.buddyShows === "on",
    settingsOpen: page !== null,
    homeWanted: home,
    notice,
    peeking: peekScreen !== undefined,
  };
  // While it may not sleep there is nothing to wake: the first touch is an ordinary one.
  // A frozen page is a picture of one screen: it never dims and never goes idle.
  // A PC asks to pair: the prompt takes the front from everything, the always-on display too, until it is answered or the core takes it away.
  const prompt = pairing ?? (moment === "pair" || moment === "pair-replaces" ? { rig: data.stats.pc, offer: "", replaces: moment === "pair-replaces" } : null);
  const [pairGone, setPairGone] = useState(false);
  const [pairChoice, setPairChoice] = useState<PairChoice>("no");
  const [pairAsked, setPairAsked] = useState<"waiting" | "stuck" | null>(null);
  const offer = prompt?.offer;
  // A new offer is a new question.
  useEffect(() => {
    setPairChoice("no");
    setPairAsked(null);
  }, [offer]);
  useEffect(() => {
    if (pairAsked !== "waiting") return;
    const timer = setTimeout(() => setPairAsked("stuck"), PAIR_STUCK_MS);
    return () => clearTimeout(timer);
  }, [pairAsked]);
  const pairUp = prompt !== null && !pairGone;
  const answerPrompt = (accepted: boolean) => {
    // The address's own prompt has nobody to answer to: it only goes away.
    if (!pairing) return setPairGone(true);
    answerPair(accepted);
    if (accepted) setPairAsked("waiting");
  };
  const idle = useIdle(frozen ? null : (url.idleMs ?? alwaysOnDelayMs(settings.alwaysOn)), canSleep(up) && !pairUp);
  // Settings never dims below 30%, so the Brightness row can always be read while it is set.
  const dim = frozen ? 0 : dimOpacity(page ? pageBrightness(settings.brightness) : settings.brightness);
  const frontInput: FrontInput = { ...up, idle };
  const front = frontOf(frontInput);
  // Settings, the Stop question, the summary and the PC going off close the home for good.
  useEffect(() => {
    if (!front.homeFits || !data.pcOn) setHome(false);
  }, [front.homeFits, data.pcOn]);
  // What was touched last must not get the browser's ring from the key that wakes the screen.
  useEffect(() => {
    if (front.alwaysOn && document.activeElement instanceof HTMLElement) document.activeElement.blur();
  }, [front.alwaysOn]);

  const track = hasTrack(data.media);
  // The colour of the cover, for the looks whose screen is lit by it.
  const artTint = useCoverTint(data.pcOn && track ? data.media.art : undefined);
  const dial = useDial({
    surface: {
      screen: settings.screen,
      tiles: data.deck.tiles,
      pcOn: data.pcOn,
      hasTrack: track,
      timerSetup: pomodoro.state === "setup",
      notice,
      undoable: undo !== null,
      covered: front.covered,
    },
    deck: data.deck,
    front: [settings.screen, data.pcOn, up.settingsOpen, front.home, up.peeking, notice, front.alwaysOn].join(),
    asleep: front.alwaysOn,
    // Only shown: `undoable` above says whether there really is something to undo.
    undo: undo ?? (inSession(pomodoro) ? url.undo : null),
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
    timerRunning: pomodoro.state === "running",
    scrubbing: focus.scrubbing,
    volumeTurned,
    holding: heldTile !== undefined,
  });

  /**
   * Puts away what the timer shows, because the person goes somewhere else. The Stop question is then
   * answered with "Keep going": nothing is ever stopped by leaving.
   */
  const leaveNotice = () => {
    if (notice === "stop") actions.cancelStop();
    if (notice === "summary") actions.dismissSummary();
    if (notice === "turn") actions.dismissTurn();
  };
  function openSettings() {
    leaveNotice();
    settingsPage.open();
  }
  /** A top button: whatever can be left is left for its screen. */
  const goTo = (index: number) => {
    const screen = SCREENS[index];
    if (!screen) return;
    leaveNotice();
    settingsPage.close();
    setHome(false);
    show(screen);
  };
  const canPeek = (index: number) => {
    const screen = SCREENS[index];
    // With the PC off only the timer has anything to show.
    return screen !== undefined && screen !== settings.screen && PEEKABLE.includes(screen) && (data.pcOn || screen === "pomodoro");
  };
  // The button whose hold put the Stop question or the summary away: letting it go does nothing more.
  const spentButton = useRef<number | null>(null);
  useCarThingInput({
    onButton: (index) => {
      if (!pairUp) goTo(index);
    },
    // Holding the button of another screen peeks at it. A screen with nothing to peek at, or
    // the one already up, is treated as a tap when the button comes up. So is any held in the home.
    // Over the Stop question and the summary it only puts them away. A changeover is in nobody's way.
    onPeek: (index) => {
      if (pairUp) return;
      const spent = notice === "stop" || notice === "summary";
      spentButton.current = spent ? index : null;
      leaveNotice();
      if (!spent && !page && !front.home && canPeek(index)) setPeeking(index);
    },
    onPeekEnd: (index, dropped) => {
      if (pairUp) return void (peeking === index && setPeeking(null));
      if (peeking === index) setPeeking(null);
      else if (spentButton.current !== index && !dropped) goTo(index);
      spentButton.current = null;
    },
    // While a peek is up only letting go, Settings and the other buttons do anything.
    // While Settings is open the dial belongs to it. In the Buddy home a press only leaves it.
    // What the timer shows comes before all of them: a press is about that alone.
    // Everything else the dial does depends on the screen in front, see focus.ts.
    onTurn: (steps) => {
      // The prompt has two answers: any turn goes to the other one.
      if (pairUp) return void (steps !== 0 && setPairChoice(steps > 0 ? "yes" : "no"));
      if (notice) return dial.turn(steps);
      if (page) return settingsPage.onEvent({ type: "turn", steps });
      // Nor may a highlight move behind the card of a hold.
      if (up.peeking || dial.held.id) return;
      dial.turn(steps);
      buddy.leanWith(steps);
    },
    onPress: () => {
      if (pairUp) return void ((pairAsked !== "waiting" || pairChoice === "no") && answerPrompt(pairChoice === "yes"));
      if (dial.isSpent()) return;
      if (notice) {
        if (!dial.isDouble()) dial.press();
      } else if (page) settingsPage.onEvent({ type: "press" });
      else if (up.peeking || dial.isDouble()) return;
      else if (front.home) {
        setHome(false);
        dial.pressMoved();
      } else dial.press();
    },
    onPressDown: () => dial.pressDown(!page && !front.home && !up.peeking && !pairUp),
    // Always passed on: a hold that is running must end when the dial comes up, whatever is in front.
    onPressUp: dial.pressUp,
    onHold: () => {
      if (pairUp || dial.isSpent()) return;
      // A slow press on a Settings row is still a press.
      if (page && !notice) settingsPage.onEvent({ type: "hold" });
      else dial.longPress();
    },
    onSettingsButton: () => {
      if (pairUp) return;
      if (page) {
        leaveNotice();
        settingsPage.close();
      } else if (OPEN_SETTINGS_WITH.settingsButton) openSettings();
    },
    onBack: () => {
      if (pairUp) answerPrompt(false);
      else if (notice) dial.back();
      else if (page) settingsPage.onEvent({ type: "back" });
      else if (front.home) setHome(false);
      else if (!up.peeking) dial.back();
    },
    // To the next screen, or back to the one before. Not while something is up over the screens.
    onSwipe: (way) => {
      if (page || front.home || notice || up.peeking || pairUp) return;
      const to = swipeTo(SCREENS, settings.screen, way);
      setSlid((last) => ({ way, to, from: settings.screen, fromKind: layers.body, turn: last.turn + 1 }));
      show(to);
    },
  });

  const { Backdrop, Tabs } = LOOK_PARTS[settings.look];
  const kind = buddyFor(settings);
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
    <Stage settings={layers.home === "dimmed" ? { ...settings, mode: "dark" } : settings} frozen={frozen} artTint={artTint} artUrl={data.media.art && coverUrl(data.media.art, location.search)}>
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
      {/* The screen a swipe left slides away under the one that comes. Liquid's glass cannot move, and a frozen page is one picture. */}
      {slidingOut && slid.way && slid.from && slid.to === settings.screen && !frozen && look !== "liquid" && !layers.home && (
        <div key={slid.turn} aria-hidden inert data-slide-out={slid.way} className="pointer-events-none relative col-start-1 row-start-2">
          <Body kind={slid.fromKind} settings={{ ...settings, screen: slid.from }} frozen={frozen} now={now} screen={{ ...screenGiven, open: undefined }} />
        </div>
      )}
      {/* Two names for the same slide, by turns, so that it runs again for each swipe. */}
      <main
        inert={layers.stop}
        data-slide={slid.way && slid.to === settings.screen ? `${slid.way}-${slid.turn % 2}` : undefined}
        className={`relative col-start-1 row-start-2 ${layers.home ? "invisible" : ""}`}
      >
        <Body kind={layers.body} settings={settings} frozen={frozen} now={moment === "off" && url.clock === undefined ? FROZEN_NOW : now} screen={screenGiven} />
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
          {/* The dial is still the volume while a changeover shows, so it shows above it. */}
          <div className={layers.turn ? "pointer-events-none absolute inset-0 z-[33]" : "contents"}>
            <VolumeOverlay media={data.media} />
          </div>
        </Fade>
      </Part>
      {playToggled && settings.screen === "stats" && !MUSIC_ON_STATS.includes(look) && layers.body === "screen" && !front.covered && !notice && (
        <Part look={look}>
          <PlayNote media={data.media} />
        </Part>
      )}
      <Part look={look}>
        <Fade show={Boolean(layers.hold && heldTile)}>
          {heldTile && <HoldOverlay label={heldTile.label} icon={heldTile.icon} pc={data.stats.pc} progress={moment === "hold" ? 1 : dial.held.progress} />}
        </Fade>
      </Part>
      <Part look={look}>
        <Fade show={layers.stop}>
          {layers.stop && (
            <div className="contents" {...dial.noticeGuard}>
              <StopQuestion pomodoro={pomodoro} answer={dial.answer} actions={actions} />
            </div>
          )}
        </Fade>
      </Part>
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
            data={data}
            still={frozen}
            dim={layers.home === "dimmed"}
            now={now}
            // The volume is said here, in place of the overlay.
            says={volumeTurned ? volumeLabel(data.media) : buddy.says}
            hop={buddy.hops}
            lean={buddy.lean}
            onPet={buddy.pet}
          />
        </Part>
      )}
      {/* Over Settings and the home, which are there again as soon as it goes. */}
      <Part look={look} fills>
        <Fade show={layers.turn || layers.summary}>
          <div className="contents" {...dial.noticeGuard}>
            {layers.turn && (
              <TurnNotice
                pomodoro={pomodoro}
                onDismiss={actions.dismissTurn}
                art={up.buddies ? <Mascot kind={kind} state={pomodoro.phase === "break" ? "cheer" : "idle"} size={210} still={frozen} /> : undefined}
                says={up.buddies ? buddy.says : null}
              />
            )}
            {layers.summary && (
              <SummaryNotice
                pomodoro={pomodoro}
                onDismiss={actions.dismissSummary}
                art={up.buddies ? <Mascot kind={kind} state="cheer" size={210} still={frozen} /> : undefined}
                says={up.buddies ? buddy.says : null}
              />
            )}
          </div>
        </Fade>
      </Part>
      {layers.glance && (
        <Part look={look} fills>
          <Glance media={data.pcOn ? data.media : { ...data.media, title: "", playing: false }} pomodoro={pomodoro} now={now} away={awayLine(data, data.stats.pc)} />
        </Part>
      )}
      {pairUp && prompt && (
        <Part look={look} fills>
          <PairQuestion pc={prompt.rig} replaces={prompt.replaces} choice={pairChoice} waiting={pairAsked !== null} stuck={pairAsked === "stuck"} onAnswer={answerPrompt} />
        </Part>
      )}
      {/* Not over the always-on display, which is dim as it is: darker still, it could not be read. */}
      {dim > 0 && !front.alwaysOn && <div aria-hidden data-dim className="pointer-events-none absolute inset-0 z-50 bg-black" style={{ opacity: dim }} />}
      <KeyProbe />
    </Stage>
  );
}
