import unittest

from sidething.pomodoro import Block, Pomodoro, classic


class PomodoroTest(unittest.TestCase):
    def test_classic_has_work_and_breaks(self):
        blocks = classic(25, 5, 4)
        self.assertEqual([b.phase for b in blocks], ["work", "break"] * 3 + ["work"])

    def test_idle_until_started(self):
        p = Pomodoro()
        self.assertEqual(p.phase, "idle")
        p.tick(10)
        self.assertEqual(p.remaining, 25 * 60)

    def test_block_rollover_and_finish(self):
        p = Pomodoro([Block("work", 3), Block("break", 2)])
        p.start()
        self.assertEqual(p.tick(3), [0])
        self.assertEqual(p.phase, "break")
        self.assertEqual(p.tick(5), [1])
        self.assertFalse(p.running)
        self.assertEqual(p.phase, "idle")

    def test_pause_stops_time(self):
        p = Pomodoro([Block("work", 10)])
        p.start()
        p.tick(4)
        p.pause()
        p.tick(4)
        self.assertEqual(p.remaining, 6)


if __name__ == "__main__":
    unittest.main()
