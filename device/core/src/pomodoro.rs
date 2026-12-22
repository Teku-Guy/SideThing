//! The Pomodoro: a list of blocks, a countdown, and four commands. No I/O: it
//! never sleeps or reads the time itself, it is handed a [`Clock`] and asked.
//!
//! It keeps time in milliseconds and reports whole seconds, because the protocol
//! speaks seconds (`remaining_s`). The count is rounded up, the way a countdown
//! is read: a block shows its full length when it starts and 0:01 during its
//! last second.

use sidething_protocol::{PomodoroCommandKind, PomodoroPhase, PomodoroStatePayload};

use crate::clock::Clock;

/// What kind of time a block is, spelled `work` or `break` in the config. The
/// protocol's `idle` is not a kind of block: it is what the state says before a
/// block has been started.
#[derive(Debug, Clone, Copy, PartialEq, Eq, serde::Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum BlockPhase {
    /// Heads-down time.
    Work,
    /// The rest after it.
    Break,
}

impl BlockPhase {
    /// The phase name as config files and PROTOCOL.md spell it.
    pub fn as_str(self) -> &'static str {
        match self {
            Self::Work => "work",
            Self::Break => "break",
        }
    }
}

impl From<BlockPhase> for PomodoroPhase {
    fn from(phase: BlockPhase) -> Self {
        match phase {
            BlockPhase::Work => Self::Work,
            BlockPhase::Break => Self::Break,
        }
    }
}

/// One block: a kind of time, and how long it lasts.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Block {
    /// Work or break.
    pub phase: BlockPhase,
    /// How long it runs, in whole minutes.
    pub minutes: u64,
}

impl Block {
    /// The block in milliseconds. Saturating, so a block built from a silly
    /// number of minutes cannot wrap: the config loader is what rejects those
    /// (`MAX_BLOCK_MINUTES`), and a `Block` built by hand still cannot overflow.
    fn millis(&self) -> u64 {
        self.minutes.saturating_mul(60).saturating_mul(1_000)
    }
}

/// Why [`Pomodoro::new`] said no.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct NoBlocks;

impl std::fmt::Display for NoBlocks {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "a pomodoro needs at least one block to count down")
    }
}

impl std::error::Error for NoBlocks {}

/// The timer, as it stands right now.
#[derive(Debug, Clone)]
pub struct Pomodoro {
    blocks: Vec<Block>,
    /// Which block is running. Equal to `blocks.len()` once the session is over.
    index: usize,
    /// Milliseconds left in this block.
    remaining_ms: u64,
    running: bool,
    /// Whether `start` has been pressed since the last reset. Before that the
    /// first block is `idle`, not `work`.
    started: bool,
    /// Where the clock stood at the last [`Pomodoro::advance`].
    last_ms: u64,
    block_done: bool,
}

impl Pomodoro {
    /// A timer ready to start on the first block. `clock` is only asked what time
    /// it is, to have somewhere to count from.
    pub fn new(blocks: Vec<Block>, clock: &dyn Clock) -> Result<Self, NoBlocks> {
        let first = blocks.first().ok_or(NoBlocks)?;
        let remaining_ms = first.millis();
        Ok(Self {
            blocks,
            index: 0,
            remaining_ms,
            running: false,
            started: false,
            last_ms: clock.now_ms(),
            block_done: false,
        })
    }

    /// The blocks, for the log and for tests.
    pub fn blocks(&self) -> &[Block] {
        &self.blocks
    }

    /// Apply one of the four commands at the time `clock` reads. Returns the
    /// blocks that ended by themselves before the command, oldest first.
    ///
    /// The time since the last [`Pomodoro::advance`] is settled first, under the
    /// old state, so a pause keeps what ran before it and a start does not count
    /// the time spent paused.
    ///
    /// A command is input, so it clears a "block done" notice that was already
    /// showing. If a block ended in that settled time, nobody has seen its
    /// notice yet: it stays up, and the command applies to the timer as it was
    /// when it was sent. So `skip` does not also skip the block that just
    /// began, and `start` does not restart a session that just ended. `reset`
    /// always goes back to the start and clears the notice.
    pub fn command(&mut self, command: PomodoroCommandKind, clock: &dyn Clock) -> Vec<usize> {
        let finished = self.advance(clock);
        let ended_now = !finished.is_empty();
        if !ended_now {
            self.block_done = false;
        }
        let session_over = self.index >= self.blocks.len();
        match command {
            PomodoroCommandKind::Start if ended_now && session_over => {}
            PomodoroCommandKind::Start => self.start(),
            PomodoroCommandKind::Pause => self.running = false,
            PomodoroCommandKind::Skip if ended_now => {}
            PomodoroCommandKind::Skip => self.skip(),
            PomodoroCommandKind::Reset => self.reset(),
        }
        finished
    }

    /// Count down. After the last block has ended, start the session again from
    /// the first block.
    fn start(&mut self) {
        if self.index >= self.blocks.len() {
            self.reset();
        }
        self.running = true;
        self.started = true;
    }

    /// Jump to the next block without saying it finished. Skipping the last
    /// block ends the session and stops the timer. Before `start` there is no
    /// block to leave, so it does nothing.
    fn skip(&mut self) {
        if !self.started || self.index >= self.blocks.len() {
            return;
        }
        self.index += 1;
        match self.blocks.get(self.index) {
            Some(next) => self.remaining_ms = next.millis(),
            None => {
                self.running = false;
                self.remaining_ms = 0;
            }
        }
    }

    /// Back to the top of the list, stopped.
    fn reset(&mut self) {
        self.index = 0;
        self.remaining_ms = self.blocks.first().map_or(0, Block::millis);
        self.running = false;
        self.started = false;
        self.block_done = false;
    }

    /// The device took input. Returns whether that actually cleared a notice, so
    /// the hub only sends a frame when something on screen changed.
    pub fn note_input(&mut self) -> bool {
        let was = self.block_done;
        self.block_done = false;
        was
    }

    /// Let the clock pass. Returns the blocks that ended by themselves, oldest
    /// first, and sets the "block done" notice for the last one.
    ///
    /// A clock that goes backwards is ignored rather than unwound: an NTP
    /// correction must not hand a block back to the user.
    pub fn advance(&mut self, clock: &dyn Clock) -> Vec<usize> {
        let now = clock.now_ms();
        let elapsed = now.saturating_sub(self.last_ms);
        self.last_ms = now.max(self.last_ms);
        let mut finished = Vec::new();
        if !self.running || elapsed == 0 {
            return finished;
        }
        let mut left = elapsed;
        while left > 0 && self.running {
            let step = self.remaining_ms.min(left);
            self.remaining_ms -= step;
            left -= step;
            if self.remaining_ms > 0 {
                break;
            }
            if self.index >= self.blocks.len() {
                self.running = false;
                break;
            }
            finished.push(self.index);
            self.index += 1;
            match self.blocks.get(self.index) {
                // The next block starts right away, and the screen says the last
                // one is over.
                Some(next) => {
                    self.remaining_ms = next.millis();
                    self.block_done = true;
                }
                // The session is over. Still a notice: the last block ended by
                // itself too, and nothing will tick again to say so.
                None => {
                    self.running = false;
                    self.block_done = true;
                }
            }
        }
        finished
    }

    /// The state of the timer, in the shape `pomodoro.state` sends.
    pub fn state(&self) -> PomodoroStatePayload {
        PomodoroStatePayload {
            phase: self.phase(),
            block_index: self.index as u64,
            blocks_total: self.blocks.len() as u64,
            remaining_s: self.remaining_ms.div_ceil(1_000),
            block_done: self.block_done,
        }
    }

    /// `idle` before the first block has been started and after the last block
    /// has ended; otherwise the phase of the current block, also while paused.
    pub fn phase(&self) -> PomodoroPhase {
        match self.blocks.get(self.index) {
            Some(_) if self.index == 0 && !self.started => PomodoroPhase::Idle,
            Some(block) => block.phase.into(),
            None => PomodoroPhase::Idle,
        }
    }

    /// Whether the timer is counting.
    pub fn running(&self) -> bool {
        self.running
    }

    /// Whether the notice is up.
    pub fn block_done(&self) -> bool {
        self.block_done
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::clock::FakeClock;

    /// 50 minutes of work, 10 of break, 50 more of work: the blocks in
    /// `config/example.toml`, so the numbers below are the ones the device shows.
    fn blocks() -> Vec<Block> {
        vec![
            Block {
                phase: BlockPhase::Work,
                minutes: 50,
            },
            Block {
                phase: BlockPhase::Break,
                minutes: 10,
            },
            Block {
                phase: BlockPhase::Work,
                minutes: 50,
            },
        ]
    }

    fn timer(clock: &FakeClock) -> Pomodoro {
        Pomodoro::new(blocks(), clock).expect("three blocks")
    }

    /// Move the clock and let the timer feel it, the way the hub does once a
    /// second. `minutes` is the whole time to pass.
    fn run(timer: &mut Pomodoro, clock: &FakeClock, minutes: u64) -> Vec<usize> {
        clock.advance(minutes * 60 * 1_000);
        timer.advance(clock)
    }

    #[test]
    fn a_timer_needs_a_block() {
        let clock = FakeClock::new();
        assert_eq!(
            Pomodoro::new(Vec::new(), &clock).unwrap_err().to_string(),
            "a pomodoro needs at least one block to count down"
        );
    }

    #[test]
    fn it_is_idle_until_you_start_it() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        assert_eq!(run(&mut timer, &clock, 20).len(), 0, "not started");
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Idle);
        assert_eq!(state.block_index, 0);
        assert_eq!(state.blocks_total, 3);
        assert_eq!(state.remaining_s, 50 * 60);
        assert!(!state.block_done, "nothing has ended");
    }

    #[test]
    fn start_counts_the_first_block_down() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 20);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Work);
        assert_eq!(state.remaining_s, 30 * 60);
        assert!(!state.block_done);
    }

    #[test]
    fn pause_keeps_the_time_left() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 20);
        timer.command(PomodoroCommandKind::Pause, &clock);
        run(&mut timer, &clock, 20);
        let state = timer.state();
        assert_eq!(state.remaining_s, 30 * 60, "paused, so nothing moved");
        assert_eq!(state.phase, PomodoroPhase::Work, "still on the same block");
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 19);
        assert_eq!(
            timer.state().remaining_s,
            11 * 60,
            "and it picks up where it was"
        );
    }

    #[test]
    fn a_block_that_ends_by_itself_asks_to_be_seen() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        assert_eq!(run(&mut timer, &clock, 50), vec![0], "the work block ended");
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Break);
        assert_eq!(state.block_index, 1);
        assert_eq!(state.remaining_s, 10 * 60);
        assert!(state.block_done);
    }

    #[test]
    fn the_notice_waits_for_input() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 50);
        run(&mut timer, &clock, 4);
        assert!(timer.state().block_done, "time passing does not clear it");
        assert!(timer.note_input(), "input says: I saw it");
        assert!(!timer.note_input(), "there is nothing left to clear");
        assert!(!timer.state().block_done);
        assert_eq!(timer.state().phase, PomodoroPhase::Break, "still resting");
        assert_eq!(timer.state().remaining_s, 6 * 60);
    }

    #[test]
    fn a_part_of_a_second_still_shows_as_that_second() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        clock.advance(1);
        timer.advance(&clock);
        assert_eq!(timer.state().remaining_s, 50 * 60);
        clock.advance(999);
        timer.advance(&clock);
        assert_eq!(timer.state().remaining_s, 50 * 60 - 1);
        clock.advance(50 * 60 * 1_000 - 1_001);
        timer.advance(&clock);
        assert_eq!(timer.state().remaining_s, 1, "the last second");
        assert_eq!(timer.state().block_index, 0);
    }

    #[test]
    fn a_command_is_input_too() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 50);
        timer.command(PomodoroCommandKind::Pause, &clock);
        assert!(!timer.state().block_done);
        assert_eq!(timer.state().phase, PomodoroPhase::Break);
    }

    #[test]
    fn a_block_that_ends_just_before_a_command_is_still_announced() {
        for command in [
            PomodoroCommandKind::Pause,
            PomodoroCommandKind::Start,
            PomodoroCommandKind::Skip,
        ] {
            let clock = FakeClock::new();
            let mut timer = timer(&clock);
            timer.command(PomodoroCommandKind::Start, &clock);
            run(&mut timer, &clock, 49);
            // The work block ends between two ticks, and then the command lands.
            clock.advance(60 * 1_000 + 200);
            assert_eq!(timer.command(command, &clock), vec![0], "{command:?}");
            let state = timer.state();
            assert!(state.block_done, "{command:?} must not hide the notice");
            assert_eq!(state.block_index, 1, "{command:?} stays on the break");
            assert_eq!(state.phase, PomodoroPhase::Break);
            assert_eq!(state.remaining_s, 10 * 60, "{command:?}");
        }
    }

    #[test]
    fn a_session_that_ends_just_before_start_is_not_restarted() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 109);
        clock.advance(60 * 1_000 + 200);
        assert_eq!(timer.command(PomodoroCommandKind::Start, &clock), vec![2]);
        let state = timer.state();
        assert!(state.block_done);
        assert_eq!(state.phase, PomodoroPhase::Idle);
        assert_eq!(state.block_index, 3);
        // The next start is a new decision, and begins the session again.
        assert!(timer.command(PomodoroCommandKind::Start, &clock).is_empty());
        assert_eq!(timer.state().block_index, 0);
        assert!(!timer.state().block_done);
    }

    #[test]
    fn reset_just_after_a_block_ended_still_resets() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        clock.advance(50 * 60 * 1_000 + 200);
        assert_eq!(timer.command(PomodoroCommandKind::Reset, &clock), vec![0]);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Idle);
        assert_eq!(state.block_index, 0);
        assert!(!state.block_done);
    }

    #[test]
    fn a_command_settles_the_time_before_it() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        // No `advance` in between: the command itself has to count the time.
        clock.advance(20 * 60 * 1_000);
        timer.command(PomodoroCommandKind::Pause, &clock);
        assert_eq!(timer.state().remaining_s, 30 * 60, "ran until the pause");
        clock.advance(20 * 60 * 1_000);
        timer.command(PomodoroCommandKind::Start, &clock);
        assert_eq!(timer.state().remaining_s, 30 * 60, "the pause cost nothing");
    }

    #[test]
    fn pausing_before_any_time_passes_is_still_the_work_block() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        timer.command(PomodoroCommandKind::Pause, &clock);
        assert_eq!(timer.state().phase, PomodoroPhase::Work);
        assert_eq!(timer.state().remaining_s, 50 * 60);
    }

    #[test]
    fn start_after_the_session_ended_begins_again() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 110);
        timer.command(PomodoroCommandKind::Start, &clock);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Work);
        assert_eq!(state.block_index, 0);
        assert_eq!(state.remaining_s, 50 * 60);
        assert!(!state.block_done);
        assert!(timer.running());
    }

    #[test]
    fn skipping_a_block_does_not_ask_for_anything() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 10);
        timer.command(PomodoroCommandKind::Skip, &clock);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Break);
        assert_eq!(
            state.remaining_s,
            10 * 60,
            "a whole break, not the rest of it"
        );
        assert!(!state.block_done, "you chose to leave, so nothing ended");
        assert!(timer.running(), "and the new block is counting");
    }

    #[test]
    fn skip_before_start_does_nothing() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        let fresh = timer.state();
        timer.command(PomodoroCommandKind::Skip, &clock);
        assert_eq!(timer.state(), fresh, "never started");
        assert!(!timer.running());

        // A reset timer has not been started either.
        timer.command(PomodoroCommandKind::Start, &clock);
        timer.command(PomodoroCommandKind::Reset, &clock);
        timer.command(PomodoroCommandKind::Skip, &clock);
        assert_eq!(timer.state(), fresh, "not started since the reset");
    }

    #[test]
    fn the_last_block_ends_the_session_and_still_asks() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        assert_eq!(run(&mut timer, &clock, 110), vec![0, 1, 2]);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Idle);
        assert_eq!(state.block_index, 3, "past the last block");
        assert_eq!(state.remaining_s, 0);
        assert!(state.block_done);
        assert!(!timer.running());
        assert_eq!(
            run(&mut timer, &clock, 30).len(),
            0,
            "a finished session does not keep ticking"
        );
    }

    #[test]
    fn skip_at_the_end_of_the_session_does_nothing() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 110);
        timer.command(PomodoroCommandKind::Skip, &clock);
        let state = timer.state();
        assert_eq!(state.block_index, 3);
        assert_eq!(state.phase, PomodoroPhase::Idle);
    }

    #[test]
    fn reset_goes_back_to_the_start_stopped() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 50);
        assert!(timer.block_done());
        timer.command(PomodoroCommandKind::Reset, &clock);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Idle);
        assert_eq!(state.block_index, 0);
        assert_eq!(state.remaining_s, 50 * 60);
        assert!(!state.block_done, "reset is not a finished block");
        assert!(!timer.running());
    }

    #[test]
    fn one_pass_catches_up_over_more_than_a_block() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        // The device slept, or the task was starved: two blocks in one go.
        assert_eq!(run(&mut timer, &clock, 65), vec![0, 1]);
        let state = timer.state();
        assert_eq!(state.phase, PomodoroPhase::Work);
        assert_eq!(state.block_index, 2);
        assert_eq!(state.remaining_s, 45 * 60);
        assert!(state.block_done);
    }

    #[test]
    fn a_clock_that_goes_backwards_changes_nothing() {
        let clock = FakeClock::new();
        let mut timer = timer(&clock);
        timer.command(PomodoroCommandKind::Start, &clock);
        run(&mut timer, &clock, 10);
        let before = timer.state().remaining_s;

        // A clock reading behind the last one, the way an NTP correction can be.
        #[derive(Debug)]
        struct Behind(u64);
        impl Clock for Behind {
            fn now_ms(&self) -> u64 {
                self.0
            }
            fn unix_ms(&self) -> u64 {
                self.0
            }
        }
        let earlier = FakeClock::now_ms(&clock) - 600_000;
        assert_eq!(timer.advance(&Behind(earlier)).len(), 0);
        assert_eq!(timer.state().remaining_s, before, "not unwound");

        run(&mut timer, &clock, 1);
        assert_eq!(
            timer.state().remaining_s,
            before - 60,
            "and it counts on from where it was"
        );
    }
}
