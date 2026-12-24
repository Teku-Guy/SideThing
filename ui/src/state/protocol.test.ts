import { describe, expect, it } from "vitest";
import { MESSAGE_TYPES, readFrame } from "./protocol";

const raw = (files: Record<string, string>) => Object.entries(files).map(([path, text]) => [path.split("/").at(-1)!, text] as const);
const VALID = raw(import.meta.glob<string>("../../../protocol/fixtures/valid/*.json", { query: "?raw", import: "default", eager: true }));
const INVALID = raw(import.meta.glob<string>("../../../protocol/fixtures/invalid/*.json", { query: "?raw", import: "default", eager: true }));
const SCHEMA = import.meta.glob<{ properties: { type: { enum: string[] } }; required: string[] }>("../../../protocol/messages.schema.json", { import: "default", eager: true });

/** Its `v` is `0.0`, which JSON.parse gives as 0: here nobody can tell the two apart. The core does. */
const SAME_IN_JS = "field-v-is-float.json";
/** The one valid fixture of a type that is in no version of the protocol. */
const FUTURE = "unknown-future-type.json";

describe("the protocol's frames", () => {
  it("finds the fixtures and the schema", () => {
    expect(VALID.length).toBeGreaterThan(50);
    expect(INVALID.length).toBeGreaterThan(60);
    expect(Object.keys(SCHEMA)).toHaveLength(1);
  });

  it("knows the message types of the schema, no more and no fewer", () => {
    expect([...MESSAGE_TYPES].sort()).toEqual([...Object.values(SCHEMA)[0]!.properties.type.enum].sort());
  });

  it.each(VALID.filter(([name]) => name !== FUTURE))("takes %s as it is", (_name, text) => {
    expect(readFrame(text)).toEqual({ ok: true, frame: JSON.parse(text) });
  });

  it("ignores a type it does not know, and does not call it an error", () => {
    expect(readFrame(VALID.find(([name]) => name === FUTURE)![1])).toEqual({ ok: true, ignored: "voice.transcript" });
  });

  it.each(INVALID.filter(([name]) => name !== SAME_IN_JS))("refuses %s", (_name, text) => {
    expect(readFrame(text)).toMatchObject({ ok: false, why: expect.any(String) });
  });

  it("lets a payload field through that it does not know, and refuses null for an optional one", () => {
    const frame = (payload: unknown) => JSON.stringify({ v: 0, type: "action.result", id: "1", ts: 1, from: "device", payload });
    expect(readFrame(frame({ action_id: "a", ok: true, later: 1 })).ok).toBe(true);
    expect(readFrame(frame({ action_id: "a", ok: true, message: null }))).toEqual({ ok: false, why: "bad payload: action.result" });
  });

  it("never says what was in a frame it refuses", () => {
    for (const [, text] of INVALID) {
      const read = readFrame(text);
      if (!read.ok) expect(read.why).toMatch(/^(not JSON|not an object|bad envelope: [a-z ]+|bad payload: [a-z.]+)$/);
    }
  });
});
