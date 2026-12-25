#!/usr/bin/env node
// Fake core: serves device/ui and plays the protocol fixtures over the UI WebSocket,
// so UI work needs no device core and no agent. See README.md in this folder.
// Node built-ins only: no install step.
"use strict";

const crypto = require("node:crypto");
const fs = require("node:fs");
const http = require("node:http");
const path = require("node:path");

const ROOT = path.resolve(__dirname, "..", "..");
const UI_DIR = path.join(ROOT, "device", "ui");
const FIXTURE_DIR = path.join(ROOT, "protocol", "fixtures", "valid");
const COOKIE = "fake_core_state";
const WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_FRAME = 1 << 20;
const MAX_QUEUED = 1 << 20; // bytes waiting for a page that has stopped reading
const ENVELOPE_FIELDS = new Set(["v", "type", "id", "re", "ts", "from", "payload"]);
const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

const AGENT_DATA = ["media-state-pc-no-art", "stats-snapshot-full", "engine-status-llama-full"];
// The agent is not online: only what the core owns, and how the link stands.
const noAgent = (link) => ["deck-layout-full", "pomodoro-state-work", link];

// What the core sends in each state. An entry is a fixture name from
// protocol/fixtures/valid, or [name, payloadOverrides] where no fixture has the
// value a state needs. Overrides change payload fields only, never the shape.
const STATES = {
  // Agent connected, everything has data.
  normal: [
    "deck-layout-full",
    "pomodoro-state-work",
    "agent-link-online",
    "time-now-pc",
    "media-state-pc-no-art",
    "stats-snapshot-full",
    "stats-snapshot-minimal",
    "engine-status-llama-full",
    "engine-status-basalt-down",
  ],
  // As normal, but a block has just ended: the notice stays until the UI reports input.
  "block-done": [
    "deck-layout-full",
    "pomodoro-state-block-done",
    "agent-link-online",
    "media-state-pc-no-art",
    "stats-snapshot-full",
    "engine-status-basalt-down",
  ],
  // Agent connected, as little data as the protocol allows.
  empty: [
    "deck-layout-minimal",
    ["pomodoro-state-work", { phase: "idle" }],
    "agent-link-online",
    "media-state-spotify-with-art",
    "stats-snapshot-minimal",
    "engine-status-basalt-down",
  ],
  // Agent offline: only what the core owns. Nothing from an agent arrives, and a
  // command that needs the agent gets no reply, because PROTOCOL.md defines none.
  offline: noAgent("agent-link-offline"),
  connecting: noAgent("agent-link-connecting"),
  // The agent offers to pair. A yes brings it online, a no gives not_paired.
  pairing: noAgent("agent-link-pairing"),
  // The same when the device already has a pairing with this PC, which a yes replaces.
  "pairing-replaces": noAgent("agent-link-pairing-replaces"),
  // As pairing, from a core that other machines can reach: it ignores a yes.
  "pairing-not-loopback": noAgent("agent-link-pairing"),
  // One state for each `attention` reason.
  "not-paired": noAgent("agent-link-not-paired"),
  "paired-elsewhere": noAgent("agent-link-paired-elsewhere"),
  "agent-unavailable": noAgent("agent-link-agent-unavailable"),
  "pairing-failed": noAgent("agent-link-pairing-failed"),
  "device-storage": noAgent("agent-link-device-storage"),
  // Core offline: the WebSocket is refused, so the UI shows its own retry state.
  "core-offline": [],
};

const LOGIN_MS = 500; // how long the login after an accepted pairing takes

const KEYS = { 1: "normal", 2: "empty", 3: "offline", 4: "core-offline" };
const KEY_FIXTURES = { d: "input-event-dial-turn", s: "input-event-settings-press" };
const KEY_HELP = [
  ...Object.entries(KEYS).map(([key, state]) => `${key} ${state}`),
  ...Object.entries(KEY_FIXTURES).map(([key, name]) => `${key} ${name.replace("input-event-", "").replace(/-/g, " ")}`),
  "q quit",
].join(", ");

// Own keys only: "constructor" and the like are not states.
const isState = (name) => typeof name === "string" && Object.hasOwn(STATES, name);

// The envelope rules of messages.schema.json and protocol/SPEC.md, for a frame from the
// UI. The type is not checked: an unknown one is ignored later, as PROTOCOL.md says.
function validEnvelope(msg) {
  return msg !== null && typeof msg === "object" && !Array.isArray(msg) &&
    Object.keys(msg).every((field) => ENVELOPE_FIELDS.has(field)) &&
    msg.v === 0 && typeof msg.type === "string" && typeof msg.id === "string" &&
    (msg.re === undefined || typeof msg.re === "string") &&
    Number.isInteger(msg.ts) && msg.ts >= 0 && msg.from === "ui" &&
    msg.payload !== null && typeof msg.payload === "object" && !Array.isArray(msg.payload);
}

// Refuses a request that a browser marks as coming from another site: by Origin when
// it sends one, and by Sec-Fetch-Site for the requests that carry no Origin, such as
// an <img>. A request with neither header (curl, a script) is let through.
function originAllowed(req) {
  if (req.headers["sec-fetch-site"] === "cross-site") return false;
  const origin = req.headers.origin;
  if (origin === undefined) return true;
  try {
    return LOCAL_HOSTS.has(new URL(origin).hostname);
  } catch {
    return false;
  }
}

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".webp": "image/webp",
  ".woff2": "font/woff2",
};

function fixture(name) {
  if (!/^[a-z0-9-]+$/.test(name)) throw new Error(`bad fixture name: ${name}`);
  return JSON.parse(fs.readFileSync(path.join(FIXTURE_DIR, `${name}.json`), "utf8"));
}

let nextId = 0;
// A fixture frame with a new id and the time now, as a live core would send it.
function fresh(frame, re) {
  const out = { ...frame, id: `fake${(nextId += 1)}`, ts: Date.now() };
  if (re !== undefined) out.re = re;
  // The core sends its own time: here this machine's, with its zone if the fixture names one.
  if (frame.type === "time.now") {
    out.from = "device";
    out.payload = { ...frame.payload, time_ms: out.ts };
    if ("utc_offset_min" in frame.payload) out.payload.utc_offset_min = -new Date().getTimezoneOffset();
  }
  return out;
}

function stateFrames(state) {
  return STATES[state].map((entry) => {
    const [name, overrides] = Array.isArray(entry) ? entry : [entry, {}];
    const frame = fixture(name);
    return { ...frame, payload: { ...frame.payload, ...overrides } };
  });
}

// ---- WebSocket (RFC 6455), server side, text frames only ----

function encodeFrame(opcode, data) {
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | opcode, len]);
  else if (len < 65536) {
    head = Buffer.alloc(4);
    head[0] = 0x80 | opcode;
    head[1] = 126;
    head.writeUInt16BE(len, 2);
  } else {
    head = Buffer.alloc(10);
    head[0] = 0x80 | opcode;
    head[1] = 127;
    head.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([head, data]);
}

// Takes one whole frame off the front of `buf`, or returns null when more bytes are needed.
function decodeFrame(buf) {
  if (buf.length < 2) return null;
  const fin = (buf[0] & 0x80) !== 0;
  const opcode = buf[0] & 0x0f;
  const masked = (buf[1] & 0x80) !== 0;
  let len = buf[1] & 0x7f;
  let offset = 2;
  if (buf[0] & 0x70) return { error: "reserved bits set" };
  if (![0x0, 0x1, 0x2, 0x8, 0x9, 0xa].includes(opcode)) return { error: "unknown opcode" };
  if (opcode >= 0x8 && (len > 125 || !fin)) return { error: "control frame too long or split" };
  if (len === 126) {
    if (buf.length < 4) return null;
    len = buf.readUInt16BE(2);
    offset = 4;
  } else if (len === 127) {
    if (buf.length < 10) return null;
    const big = buf.readBigUInt64BE(2);
    if (big > BigInt(MAX_FRAME)) return { error: "frame too large" };
    len = Number(big);
    offset = 10;
  }
  if (len > MAX_FRAME) return { error: "frame too large" };
  if (!masked) return { error: "client frame not masked" };
  if (buf.length < offset + 4 + len) return null;
  const mask = buf.subarray(offset, offset + 4);
  const data = Buffer.from(buf.subarray(offset + 4, offset + 4 + len));
  for (let i = 0; i < len; i += 1) data[i] ^= mask[i % 4];
  return { fin, opcode, data, size: offset + 4 + len };
}

// ---- One connected UI ----

class Connection {
  constructor(socket, state, log) {
    this.socket = socket;
    this.log = log;
    this.buffer = Buffer.alloc(0);
    this.saidHello = false;
    this.dead = false;
    this.ticks = 0;
    this.setState(state, false);
    this.timer = setInterval(() => this.tick(), 1000);
    socket.on("data", (chunk) => this.onData(chunk));
    socket.on("error", () => {});
  }

  // Loads the frames of `state`. `push` sends them now; a new link waits for hello.
  setState(state, push) {
    this.state = state;
    this.current = new Map(); // key -> last frame of that kind, kept so replies can change it
    for (const frame of stateFrames(state)) this.current.set(Connection.key(frame), frame);
    const pomodoro = this.current.get("pomodoro.state");
    this.pomodoroRunning = Boolean(pomodoro) && pomodoro.payload.phase !== "idle";
    this.pomodoroStart = pomodoro ? { ...pomodoro.payload } : null;
    if (push) this.sendAll();
  }

  // Sends one fixture. A Pomodoro one also becomes the timer's state, so the next tick
  // carries on from it instead of taking it back.
  play(frame) {
    if (frame.type === "pomodoro.state") {
      this.current.set(frame.type, structuredClone(frame));
      this.pomodoroRunning = frame.payload.phase !== "idle";
    }
    if (frame.type === "agent.link") return this.setLink(frame);
    this.send(frame);
  }

  // The link to one agent stands like this now. Later replies go by it.
  setLink(frame) {
    this.current.set(Connection.key(frame), structuredClone(frame));
    this.send(frame);
  }

  agentUp() {
    return [...this.current.values()].some((f) => f.type === "agent.link" && f.payload.state === "online");
  }

  // The first answer to the prompt that is up counts; any other is logged and ignored.
  agentPair({ rig, offer, accepted }) {
    const key = `agent.link:${rig}`;
    const asked = this.current.get(key)?.payload;
    if (asked?.state !== "pairing" || asked.offer !== offer) return this.log("ignored: that prompt is over");
    if (accepted && this.state === "pairing-not-loopback") return this.log("ignored: a pairing is accepted on the device only");
    const link = (name) => {
      const frame = fixture(name);
      frame.payload.rig = rig;
      this.setLink(frame);
      return this.current.get(key);
    };
    if (!accepted) return void link("agent-link-not-paired");
    const connecting = link("agent-link-connecting");
    setTimeout(() => {
      if (this.dead || this.current.get(key) !== connecting) return; // another state came meanwhile
      link("agent-link-online");
      for (const name of AGENT_DATA) {
        const frame = fixture(name);
        this.current.set(Connection.key(frame), frame);
        this.send(frame);
      }
    }, LOGIN_MS).unref();
  }

  // One slot per engine and per rig, so two engines do not overwrite each other.
  static key(frame) {
    const p = frame.payload;
    if (frame.type === "engine.status") return `${frame.type}:${p.rig}:${p.engine}`;
    if (frame.type === "stats.snapshot" || frame.type === "agent.link") return `${frame.type}:${p.rig}`;
    return frame.type;
  }

  send(frame, re) {
    if (this.dead || this.socket.destroyed) return;
    this.socket.write(encodeFrame(0x1, Buffer.from(JSON.stringify(fresh(frame, re)))));
    // A page that stopped reading must not make the queue grow without end.
    if (this.socket.writableLength > MAX_QUEUED) {
      this.log("closing link: the page is not reading");
      this.dead = true;
      clearInterval(this.timer);
      this.socket.destroy();
    }
  }

  sendAll() {
    for (const frame of this.current.values()) this.send(frame);
  }

  // A clean close. The socket is destroyed if the other side does not finish it.
  close() {
    if (this.dead) return;
    this.dead = true;
    clearInterval(this.timer);
    if (this.socket.destroyed) return;
    this.socket.end(encodeFrame(0x8, Buffer.alloc(0)));
    setTimeout(() => this.socket.destroy(), 1000).unref();
  }

  // A protocol error: say so, read nothing more and drop the socket.
  fail(reason) {
    if (this.dead) return;
    this.dead = true;
    this.log(`closing link: ${reason}`);
    clearInterval(this.timer);
    this.buffer = Buffer.alloc(0);
    this.socket.pause();
    const code = Buffer.from([0x03, 0xea]); // 1002, protocol error
    this.socket.write(encodeFrame(0x8, code), () => this.socket.destroy());
    setTimeout(() => this.socket.destroy(), 1000).unref();
  }

  onData(chunk) {
    if (this.dead) return;
    this.buffer = Buffer.concat([this.buffer, chunk]);
    for (;;) {
      const frame = decodeFrame(this.buffer);
      if (!frame) return;
      if (frame.error || !frame.fin || frame.opcode === 0x0 || frame.opcode === 0x2) {
        return this.fail(frame.error || "only whole text frames are supported");
      }
      this.buffer = this.buffer.subarray(frame.size);
      if (frame.opcode === 0x8) return this.close();
      if (frame.opcode === 0x9) this.socket.write(encodeFrame(0xa, frame.data));
      if (frame.opcode === 0x1) this.onText(frame.data.toString("utf8"));
    }
  }

  onText(text) {
    let msg;
    try {
      msg = JSON.parse(text);
    } catch {
      msg = null;
    }
    if (!validEnvelope(msg)) {
      this.log("ui -> bad frame");
      const re = msg && typeof msg.id === "string" ? msg.id : undefined;
      return this.send(fixture("error-minimal"), re);
    }
    this.log(`ui -> ${msg.type} ${JSON.stringify(msg.payload)}`);
    // PROTOCOL.md: hello is the client's first frame. Anything else first is refused, not acted on.
    if (!this.saidHello && msg.type !== "hello") {
      this.log("refused: the first frame must be hello");
      return this.send(fixture("error-minimal"), msg.id);
    }
    const agentUp = this.agentUp();
    if (msg.type === "hello") {
      this.saidHello = true;
      this.sendAll();
    } else if (msg.type === "input.event") {
      // The interim input rule in device/core/SPEC.md: any input clears the notice, no more.
      const pomodoro = this.current.get("pomodoro.state");
      if (pomodoro && pomodoro.payload.block_done) {
        delete pomodoro.payload.block_done; // left out when not true, never false
        this.send(pomodoro);
      }
    } else if (msg.type === "pomodoro.command") {
      this.pomodoroCommand(msg.payload.command);
    } else if (msg.type === "agent.pair") {
      const { rig, offer, accepted } = msg.payload;
      if (typeof rig !== "string" || typeof offer !== "string" || typeof accepted !== "boolean") {
        const error = fixture("error-payload-re");
        error.payload.re = msg.id;
        return this.send(error, msg.id);
      }
      this.agentPair(msg.payload);
    } else if (msg.type === "action.run") {
      if (typeof msg.payload.action_id !== "string") {
        const error = fixture("error-payload-re");
        error.payload.re = msg.id;
        return this.send(error, msg.id);
      }
      // With the agent offline nobody answers: PROTOCOL.md defines no reply from the core.
      if (!agentUp) return this.log("no reply: the agent is offline");
      const result = fixture("action-result-ok");
      result.payload.action_id = msg.payload.action_id;
      this.send(result, msg.id);
    } else if (msg.type === "media.command") {
      const media = this.current.get("media.state");
      if (!agentUp || !media) return this.log("no reply: the agent is offline");
      if (msg.payload.command === "play_pause") media.payload.playing = !media.payload.playing;
      this.send(media);
    }
    // Any other type is ignored, as PROTOCOL.md says.
  }

  // A stand-in for the real timer: enough for the UI to see every phase.
  pomodoroCommand(command) {
    const frame = this.current.get("pomodoro.state");
    if (!frame) return;
    const p = frame.payload;
    delete p.block_done; // a command is input too
    if (command === "start") {
      if (p.phase === "idle") p.phase = "work";
      this.pomodoroRunning = true;
    } else if (command === "pause") {
      this.pomodoroRunning = false;
    } else if (command === "skip") {
      p.phase = p.phase === "work" ? "break" : "work";
      p.block_index = (p.block_index + 1) % p.blocks_total;
      p.remaining_s = p.phase === "break" ? 300 : this.pomodoroStart.remaining_s;
      this.pomodoroRunning = true;
    } else if (command === "reset") {
      Object.assign(p, this.pomodoroStart, { phase: "idle", block_index: 0 });
      delete p.block_done;
      this.pomodoroRunning = false;
    }
    this.send(frame);
  }

  // Once a second: move the clocks on, and repeat the agent's data as a poll would.
  tick() {
    if (!this.saidHello || this.dead) return;
    this.ticks += 1;
    for (const frame of this.current.values()) {
      const p = frame.payload;
      if (frame.type === "pomodoro.state") {
        if (!this.pomodoroRunning) continue;
        p.remaining_s = p.remaining_s > 0 ? p.remaining_s - 1 : this.pomodoroStart.remaining_s;
        this.send(frame);
      } else if (frame.type === "media.state") {
        if (!p.playing) continue;
        p.position_ms = p.duration_ms > 0 ? (p.position_ms + 1000) % p.duration_ms : 0;
        this.send(frame);
      } else if (frame.type === "time.now") {
        if (this.ticks % 60 === 0) this.send(frame); // once a minute, as the core does
      } else if (frame.type !== "deck.layout" && frame.type !== "agent.link" && this.ticks % 2 === 0) {
        this.send(frame);
      }
    }
  }
}

// ---- HTTP: the UI files, the state cookie and two control URLs ----

function createFakeCore({ state = "normal", log = () => {} } = {}) {
  if (!isState(state)) throw new Error(`unknown state: ${state}`);
  const connections = new Set();
  // `token` changes on every switch. A browser's own ?state= choice is stored with the
  // token of its time, so a later switch outdates it: the most recent switch wins.
  const core = { state, connections, token: crypto.randomBytes(4).toString("hex") };

  // Switches every page: the ones open now, and any that connects later.
  core.setState = (next) => {
    core.state = next;
    core.token = crypto.randomBytes(4).toString("hex");
    log(`state: ${next}`);
    for (const conn of [...connections]) {
      if (next === "core-offline") conn.close();
      else conn.setState(next, conn.saidHello);
    }
  };

  core.sendFixture = (name) => {
    const frame = fixture(name);
    log(`core -> ${frame.type} (${name})`);
    for (const conn of connections) conn.play(frame);
  };

  // This browser's own choice, unless a switch has happened since it was made.
  const cookieState = (req) => {
    const match = new RegExp(`(?:^|;\\s*)${COOKIE}=([a-z-]+)\\.([0-9a-f]+)`).exec(req.headers.cookie || "");
    return match && isState(match[1]) && match[2] === core.token ? match[1] : null;
  };

  const text = (res, code, body) => {
    res.writeHead(code, { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" });
    res.end(`${body}\n`);
  };

  const handle = (req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (url.pathname.startsWith("/_fake/") && !originAllowed(req)) return text(res, 403, "forbidden origin");
    if (url.pathname === "/_fake/state") {
      const set = url.searchParams.get("set");
      if (set !== null && !isState(set)) return text(res, 400, `states: ${Object.keys(STATES).join(", ")}`);
      if (set !== null) core.setState(set);
      return text(res, 200, core.state);
    }
    if (url.pathname === "/_fake/send") {
      try {
        core.sendFixture(url.searchParams.get("fixture") || "");
      } catch {
        return text(res, 400, "fixture: a file name from protocol/fixtures/valid, without .json");
      }
      return text(res, 200, "sent");
    }

    let rel = decodeURIComponent(url.pathname);
    if (rel.includes("\0")) return text(res, 400, "bad path");
    if (rel.endsWith("/")) rel += "index.html";
    const file = path.join(UI_DIR, rel);
    if (!file.startsWith(UI_DIR + path.sep)) return text(res, 403, "forbidden");
    fs.readFile(file, (err, body) => {
      if (err) return text(res, 404, "not found");
      const headers = {
        "content-type": MIME[path.extname(file)] || "application/octet-stream",
        "cache-control": "no-store",
      };
      if (path.basename(file) === "index.html") {
        // ?state= on the page picks the state for this browser's next WebSocket.
        // A page loaded without it follows the server's state again.
        const wanted = url.searchParams.get("state");
        headers["set-cookie"] = isState(wanted)
          ? `${COOKIE}=${wanted}.${core.token}; Path=/; SameSite=Strict`
          : `${COOKIE}=; Path=/; Max-Age=0; SameSite=Strict`;
      }
      res.writeHead(200, headers);
      res.end(body);
    });
  };

  // A request this cannot parse is the sender's mistake, never a reason to stop.
  core.server = http.createServer((req, res) => {
    try {
      handle(req, res);
    } catch {
      if (res.headersSent) res.destroy();
      else text(res, 400, "bad request");
    }
  });

  const refuse = (socket, status) => socket.end(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);

  core.server.on("upgrade", (req, socket, head) => {
    socket.on("error", () => {});
    let state;
    try {
      const key = req.headers["sec-websocket-key"];
      if (new URL(req.url, "http://localhost").pathname !== "/ws" || !key) return refuse(socket, "400 Bad Request");
      if (!originAllowed(req)) return refuse(socket, "403 Forbidden");
      state = cookieState(req) || core.state;
      if (state === "core-offline") return refuse(socket, "503 Service Unavailable");
      const accept = crypto.createHash("sha1").update(key + WS_GUID).digest("base64");
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n" +
          `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
      );
    } catch {
      return refuse(socket, "400 Bad Request");
    }
    const conn = new Connection(socket, state, log);
    connections.add(conn);
    log(`ui connected (${state})`);
    socket.on("close", () => {
      clearInterval(conn.timer);
      connections.delete(conn);
      log("ui disconnected");
    });
    // Frames that arrived in the same packet as the handshake.
    if (head && head.length) conn.onData(head);
  });

  core.close = () =>
    new Promise((resolve) => {
      for (const conn of [...connections]) conn.close();
      core.server.close(() => resolve());
      core.server.closeAllConnections();
    });

  return core;
}

function main() {
  const args = process.argv.slice(2);
  const arg = (name, fallback) => {
    const i = args.indexOf(name);
    return i === -1 ? fallback : args[i + 1];
  };
  const port = Number(arg("--port", "8765"));
  const state = arg("--state", "normal");
  const usage = `usage: node tools/fake-core/server.js [--port 8765] [--state ${Object.keys(STATES).join("|")}]`;
  if (args.includes("--help")) {
    console.log(usage);
    process.exit(0);
  }
  if (!isState(state) || !Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`${usage} (the port is a whole number from 0 to 65535)`);
    process.exit(2);
  }

  const log = (line) => console.log(`${new Date().toISOString().slice(11, 19)} ${line}`);
  const core = createFakeCore({ state, log });
  core.server.on("error", (err) => {
    console.error(
      err.code === "EADDRINUSE"
        ? `Port ${port} is already in use. Stop what holds it, or pick another with --port <n>.`
        : `Cannot listen on port ${port} (${err.code || err.message}). Pick another with --port <n>.`,
    );
    process.exit(1);
  });
  // Loopback only: this is a development tool and has no auth.
  core.server.listen(port, "127.0.0.1", () => {
    console.log(`Fake core: http://localhost:${core.server.address().port}/?state=${state}`);
    console.log(`Keys: ${KEY_HELP}`);
  });

  if (process.stdin.isTTY) {
    process.stdin.setRawMode(true);
    process.stdin.resume();
    process.stdin.on("data", (data) => {
      const key = data.toString();
      if (key === "q" || key === "\u0003") process.exit(0);
      if (Object.hasOwn(KEYS, key)) core.setState(KEYS[key]);
      if (Object.hasOwn(KEY_FIXTURES, key)) core.sendFixture(KEY_FIXTURES[key]);
    });
  }
}

module.exports = { createFakeCore, STATES, KEY_HELP };

if (require.main === module) main();
