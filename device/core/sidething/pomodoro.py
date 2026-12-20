"""Pomodoro with user-defined blocks. Pure logic: call tick() with elapsed seconds."""
from dataclasses import dataclass, field
from typing import List


@dataclass
class Block:
    phase: str  # "work" or "break"
    seconds: int


def classic(work_min=25, short_break_min=5, rounds=4) -> List[Block]:
    blocks = []
    for i in range(rounds):
        blocks.append(Block("work", work_min * 60))
        if i < rounds - 1:
            blocks.append(Block("break", short_break_min * 60))
    return blocks


@dataclass
class Pomodoro:
    blocks: List[Block] = field(default_factory=classic)
    index: int = 0
    remaining: int = 0
    running: bool = False

    def __post_init__(self):
        self.remaining = self.blocks[0].seconds if self.blocks else 0

    @property
    def phase(self):
        if not self.running and self.index == 0 and self.remaining == self.blocks[0].seconds:
            return "idle"
        if self.index >= len(self.blocks):
            return "idle"
        return self.blocks[self.index].phase

    def start(self):
        if self.index >= len(self.blocks):
            self.reset()
        self.running = True

    def pause(self):
        self.running = False

    def reset(self):
        self.index = 0
        self.remaining = self.blocks[0].seconds if self.blocks else 0
        self.running = False

    def skip(self):
        """Jump to the next block. Returns True when the whole session is finished."""
        self.index += 1
        if self.index >= len(self.blocks):
            self.running = False
            self.remaining = 0
            return True
        self.remaining = self.blocks[self.index].seconds
        return False

    def tick(self, seconds=1):
        """Advance time. Returns a list of finished block indexes (for chimes or companion cheers)."""
        finished = []
        if not self.running:
            return finished
        while seconds > 0 and self.running:
            step = min(seconds, self.remaining)
            self.remaining -= step
            seconds -= step
            if self.remaining == 0:
                finished.append(self.index)
                if self.skip():
                    break
        return finished

    def state(self):
        return {
            "phase": self.phase,
            "block_index": self.index,
            "blocks_total": len(self.blocks),
            "remaining_s": self.remaining,
        }
