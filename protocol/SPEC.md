# protocol

The Rust implementation of the Side Thing wire format, version 0.
[`PROTOCOL.md`](PROTOCOL.md) is the source of truth for the format and
[`messages.schema.json`](messages.schema.json) is its machine-readable envelope;
this crate is the code that makes a frame mean the same thing on the Car Thing
as it does on the PC.

## Owns

- The envelope: `v`, `type`, `id`, optional `re`, `ts`, `from`, `payload`, and
  the rule that only those seven keys may sit at the top level.
- The payload shape of every message type v1 uses, including their enum values.
- Reading and writing it: `Envelope::decode`, `Envelope::encode`, and
  `ProtocolError`, which carries an `ErrorKind` a caller can branch on.
- What it does not know: a `type` this build does not speak decodes to
  `MessageType::Unknown`, keeping its name and payload, so a newer sender is
  ignored and logged instead of rejected. The v2 `notify` and `companion.mood`
  land there until their tickets arrive.

## Must not

- Open a socket, spawn a thread, hold a timer or touch a file. This is a data
  format and nothing else, so the core, the UI and the agent can all use it.
- Decide what a message means for behaviour. It answers only "is this frame
  valid, and what does it hold".
- Invent a message type. A new type goes into `PROTOCOL.md` and
  `messages.schema.json` first, in its own commit, then here (AGENTS.md: change
  the protocol first). Tickets 34, 16 and 24 own pairing, auth and PC activity.
- Rename a field or enum value already on the wire, or raise `v`, without a
  protocol change the reviewer has signed off.
- Take a third dependency.

## Dependencies and why

- **`serde`** with `derive`: the field names, optional fields and enum spellings
  written in `PROTOCOL.md` map straight onto struct attributes, so the doc and
  the code cannot quietly drift out of agreement.
- **`serde_json`**: the wire format is one JSON object per frame. Its `Value` is
  also how an unknown type's payload is held untouched, and what the fixtures in
  `protocol/fixtures` are parsed with.

Those two and nothing else: this crate is compiled into a 512 MB device that has
to stay under the 15 MB core budget in AGENTS.md, so a heavier schema or
validation library is not affordable here. Ticket #14 set that limit.

## Deliberate choices

- Unknown fields *inside* a known payload are accepted and dropped, so a newer
  sender does not break an older receiver. An unknown field at the top level is
  refused, because the schema sets `additionalProperties: false`.
- `decode` takes text and never panics. Bad JSON, a non-object frame, a version
  it does not speak, a wrong field type, a bad `from`, a payload that is not an
  object, an unknown envelope key and a known type with a bad payload all come
  back as a `ProtocolError`, as do absurd numbers and deeply nested junk.
- `encode` leaves an absent `re` out of the JSON rather than writing `null`, and
  refuses to write a frame whose `v` is not what this build speaks.
- `encode` refuses a `type` and a `payload` that were not built as a pair — an
  `Unknown` naming a type this build knows, an `Unknown` payload that is not an
  object, a typed payload under the wrong type — and an `Agent` whose rig name
  `Source::parse` would refuse, so `Source::Agent("My PC")` cannot write
  `"from":"agent:My PC"`. Every frame `encode` writes is one `decode` takes back.
- `encode` refuses a payload holding a NaN or an infinity in any `f64` field,
  because `serde_json` writes those as `null` and the receiver would reject the
  frame it got.
- `ts` is a non-negative integer in Unix milliseconds; a float, a negative or a
  string is a `FieldType` error.
- `Source` re-implements the schema's `from` pattern by hand, because `regex` is
  one of the dependencies this crate must not take.

## How to test

From the repo root: `cargo test -p sidething-protocol`.

The tests read the frames in [`fixtures/valid`](fixtures/valid) and
[`fixtures/invalid`](fixtures/invalid) — one frame per file, plain JSON, so the
device core, the agent and the UI tests can use the same frames:

- every valid frame decodes, encodes, and equals the original compared as JSON;
- every v1 type has a fixture, and every optional payload field shows up both
  with and without the field, so an empty folder or an uncovered type fails the
  run rather than passing quietly;
- every invalid frame fails with the `ErrorKind` named in the test's table, and
  its message mentions the field at fault, so a frame cannot pass by being
  rejected for some unrelated reason;
- unknown types must decode to `Unknown` with their payload intact;
- `src/envelope.rs` unit-tests the `from` pattern at its edges.

`cargo fmt --all --check` and `cargo clippy --workspace --all-targets -- -D warnings`
must stay clean. Linux is not tested yet; the CI in #30 covers it.
