"""Side Thing device core: serves the UI and relays messages.

Run: python3 -m sidething.main --ui ../ui
"""
import argparse
import asyncio
import logging
from pathlib import Path

from aiohttp import web

from . import protocol
from .pomodoro import Pomodoro

log = logging.getLogger("sidething")


class Hub:
    def __init__(self):
        self.ui_clients = set()
        self.pomodoro = Pomodoro()

    async def broadcast(self, type_, payload):
        frame = protocol.encode(protocol.make(type_, payload))
        for ws in list(self.ui_clients):
            try:
                await ws.send_str(frame)
            except ConnectionError:
                self.ui_clients.discard(ws)

    async def handle(self, msg):
        t = msg["type"]
        p = msg["payload"]
        if t == "pomodoro.command":
            cmd = p.get("command")
            if cmd == "start":
                self.pomodoro.start()
            elif cmd == "pause":
                self.pomodoro.pause()
            elif cmd == "skip":
                self.pomodoro.skip()
            elif cmd == "reset":
                self.pomodoro.reset()
            await self.broadcast("pomodoro.state", self.pomodoro.state())
        else:
            # TODO: route media.command, action.run, power.command to agents.
            log.info("unhandled %s", t)

    async def pomodoro_loop(self):
        while True:
            await asyncio.sleep(1)
            if self.pomodoro.running:
                finished = self.pomodoro.tick(1)
                await self.broadcast("pomodoro.state", self.pomodoro.state())
                if finished:
                    await self.broadcast("companion.mood", {"state": "cheer"})


async def ws_handler(request):
    hub = request.app["hub"]
    ws = web.WebSocketResponse(heartbeat=20)
    await ws.prepare(request)
    hub.ui_clients.add(ws)
    try:
        async for frame in ws:
            if frame.type == web.WSMsgType.TEXT:
                msg = protocol.decode(frame.data)
                if msg is not None:
                    await hub.handle(msg)
    finally:
        hub.ui_clients.discard(ws)
    return ws


def build_app(ui_dir: Path):
    app = web.Application()
    app["hub"] = Hub()
    app.router.add_get("/ws", ws_handler)
    app.router.add_get("/", lambda r: web.FileResponse(ui_dir / "index.html"))
    app.router.add_static("/", ui_dir)

    async def start_background(app):
        app["pomodoro_task"] = asyncio.create_task(app["hub"].pomodoro_loop())

    async def stop_background(app):
        app["pomodoro_task"].cancel()

    app.on_startup.append(start_background)
    app.on_cleanup.append(stop_background)
    return app


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--ui", default=str(Path(__file__).resolve().parents[2] / "ui"))
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--port", type=int, default=8765)
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO)
    web.run_app(build_app(Path(args.ui)), host=args.host, port=args.port)


if __name__ == "__main__":
    main()
