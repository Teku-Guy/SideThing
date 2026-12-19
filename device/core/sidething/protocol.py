"""Envelope helpers for the Side Thing protocol (see protocol/PROTOCOL.md)."""
import json
import time
import uuid

VERSION = 0


def make(type_, payload=None, sender="device", re=None):
    msg = {
        "v": VERSION,
        "type": type_,
        "id": uuid.uuid4().hex[:8],
        "ts": int(time.time() * 1000),
        "from": sender,
        "payload": payload or {},
    }
    if re is not None:
        msg["re"] = re
    return msg


def encode(msg):
    return json.dumps(msg, separators=(",", ":"))


def decode(text):
    """Parse a frame. Returns None for anything that is not a valid envelope."""
    try:
        msg = json.loads(text)
    except ValueError:
        return None
    if not isinstance(msg, dict):
        return None
    for key in ("v", "type", "id", "ts", "from", "payload"):
        if key not in msg:
            return None
    if not isinstance(msg["payload"], dict):
        return None
    return msg
