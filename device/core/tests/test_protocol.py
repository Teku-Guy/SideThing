import unittest

from sidething import protocol


class ProtocolTest(unittest.TestCase):
    def test_round_trip(self):
        msg = protocol.make("notify", {"app": "Messages"})
        self.assertEqual(protocol.decode(protocol.encode(msg)), msg)

    def test_rejects_bad_frames(self):
        self.assertIsNone(protocol.decode("not json"))
        self.assertIsNone(protocol.decode("[]"))
        self.assertIsNone(protocol.decode('{"type": "x"}'))


if __name__ == "__main__":
    unittest.main()
