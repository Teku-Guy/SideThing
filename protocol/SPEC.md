# protocol

Reads and writes Side Thing protocol v0 in Rust, for the device core and the agent.
[`PROTOCOL.md`](PROTOCOL.md) is the source of truth and
[`messages.schema.json`](messages.schema.json) describes the envelope.

## Owns

- The envelope, and the rule that it has no other top-level fields.
- The payload of every v1 message type and its named values.
- `Envelope::new`, `encode` and `decode`, and the errors they return.
- `Token`, `Nonce` and `Proof`: 64 lowercase hex characters each, refused otherwise when
  made or read. `{:?}` never shows a token or a proof, and `==` looks at every byte so the
  time a comparison takes says nothing about them.
- `proof`, the one HMAC both sides of the agent link must compute alike.

## Must not

- Open a socket, start a thread, keep time or touch a file.
- Decide what a message does. It only says whether a frame is valid and what it holds.
- Add a message type, field or value before `PROTOCOL.md` has it.
- Take a dependency beyond the four below.

## Dependencies

- `serde` (with `derive`) maps the payload structs to JSON.
- `serde_json` is the wire format, and its `Value` holds the payload of an unknown type.
- `hmac` and `sha2` (RustCrypto, no default features) compute `proof`. The standard
  library has no SHA-256, and a proof written twice, once per side, is a proof that can
  differ. They are 0.12 and 0.10, the line that shares `digest` 0.10 with the `sha1` the WebSocket
  handshake already brings into both programs.

## Rules for callers

- **Type and version** are not fields of `Envelope`. The payload decides the type, and
  `encode` writes version 0.
- **Token:** it goes on the wire only in `pair.offer`. Prove it with `proof`, compare proofs
  with `==`, and never put `expose()` in a log.
- **Unknown type:** decodes to `Payload::Unknown`. Log it and ignore it. `notify` and
  `companion.mood` are v2, so they land here.
- **Unknown field:** ignored inside a payload, refused at the top level.
- **Unknown named value**, such as a new `action`: refused as `InvalidPayload`. Log it, drop
  the frame and keep the link open.
- **Optional fields** are left out, never null. Null is refused.
- **Whole numbers:** times in ms or s, MB, token totals and block counts. Round before
  sending, because a fraction is refused.
- **Another version** is reported before anything else about the frame.
- **Answering a bad frame:** `DecodeError` carries the frame's `id` when it had one. Use it
  as `re` in the `error` you send back, in both the envelope and the payload.
- **`block_done`** is a `bool` that is written only when `true`. `false` on the wire is refused.
- **`encode` refuses** what `decode` would not take back: a bad agent name, NaN or infinity,
  and a `Payload::Unknown` that names a known type or is not an object.

## How to test

From the repo root: `cargo test -p sidething-protocol`.

- `fixtures/valid` and `fixtures/invalid` hold one plain JSON frame per file, for other
  modules to reuse. Each invalid frame must fail for the reason listed in `tests/fixtures.rs`.
- One test lists every named value next to its text in `PROTOCOL.md`. Add new ones there.

Linux is not tested yet; the CI in #30 covers it.
