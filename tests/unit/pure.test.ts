// Pure libraries: JSON Patch, scopes, context envelopes, audio framing,
// look-alike detection and CSP checks.
import { describe, expect, it } from "vitest";
import { applyPatch } from "@/lib/bf/jsonpatch";
import { grantCovers, isRuntimeScope, describeScope } from "@/lib/bf/scopes";
import { buildContextEntries, envelopeFor } from "@/lib/bf/context";
import {
  Pcm16Framer,
  PCM16_BYTES_PER_FRAME,
  downsampleTo16k,
  floatToPcm16,
  negotiateFormat,
  parseAppMessage,
  parseHostMessage,
} from "@/lib/bf/audio";
import { lookalikeWarnings, displayHost } from "@/lib/bf/lookalike";
import { checkAppCsp } from "@/lib/bf/csp";
import { appFromCompartment } from "@/lib/data/legacy";
import { userData } from "./helpers";

describe("applyPatch (RFC 6902)", () => {
  it("applies add, replace, remove, move, copy and test without mutating", () => {
    const doc = { a: 1, list: [1, 2], nested: { x: true } };
    const out = applyPatch(doc, [
      { op: "replace", path: "/a", value: 2 },
      { op: "add", path: "/list/-", value: 3 },
      { op: "remove", path: "/nested/x" },
      { op: "copy", from: "/a", path: "/b" },
      { op: "move", from: "/b", path: "/c" },
      { op: "test", path: "/c", value: 2 },
    ]);
    expect(out).toEqual({ a: 2, list: [1, 2, 3], nested: {}, c: 2 });
    expect(doc).toEqual({ a: 1, list: [1, 2], nested: { x: true } });
  });
  it("replaces the root", () => {
    expect(
      applyPatch({ a: 1 }, [{ op: "replace", path: "", value: { b: 2 } }]),
    ).toEqual({ b: 2 });
  });
  it("rejects invalid operations", () => {
    expect(() =>
      applyPatch({}, [{ op: "replace", path: "/missing", value: 1 }]),
    ).toThrow();
    expect(() =>
      applyPatch({ a: 1 }, [{ op: "test", path: "/a", value: 2 }]),
    ).toThrow();
  });
});

describe("scopes", () => {
  it("a broad grant covers narrower scopes, but memory topics never widen", () => {
    expect(
      grantCovers("context.preferences.read", "context.preferences.read:units"),
    ).toBe(true);
    expect(
      grantCovers("context.memory.read:music", "context.memory.read:travel"),
    ).toBe(false);
    expect(
      grantCovers("context.memory.read", "context.memory.read:music"),
    ).toBe(false);
  });
  it("knows which scopes are runtime-only", () => {
    expect(isRuntimeScope("audio.input")).toBe(true);
    expect(isRuntimeScope("context.memory.read:music")).toBe(true);
    expect(isRuntimeScope("profile")).toBe(false);
    expect(describeScope("made.up").label).toMatch(/Unknown/);
  });
});

describe("context envelopes (bf-context/0)", () => {
  it("delivers only granted scopes", () => {
    const entries = buildContextEntries(
      ["profile", "context.memory.read:music"],
      userData,
    );
    expect(entries.map((e) => e.description)).toEqual([
      "bf-context:context.memory.read:music",
      "bf-context:profile",
    ]);
    expect(entries.join()).not.toContain("sam@example.com");
  });
  it("never includes private or unconfirmed memory", () => {
    const env = envelopeFor("context.memory.read:music", userData)!;
    expect(env.items!.map((i) => i.text)).toEqual(["Likes deep house."]);
  });
  it("returns nothing for a scope with no data", () => {
    expect(envelopeFor("context.memory.read:food", userData)).toBeUndefined();
  });
});

describe("bf-audio/0", () => {
  it("frames 16 kHz audio into exact 20 ms PCM16 frames, keeping the remainder", () => {
    const f = new Pcm16Framer();
    expect(f.push(new Float32Array(500))).toHaveLength(1);
    const frames = f.push(new Float32Array(500));
    expect(frames).toHaveLength(2);
    expect(frames[0].byteLength).toBe(PCM16_BYTES_PER_FRAME);
  });
  it("downsamples 48 kHz to 16 kHz and clamps PCM16", () => {
    expect(downsampleTo16k(new Float32Array(4800), 48000)).toHaveLength(1600);
    const v = new DataView(floatToPcm16(new Float32Array([2, -2, 0])));
    expect([
      v.getInt16(0, true),
      v.getInt16(2, true),
      v.getInt16(4, true),
    ]).toEqual([32767, -32768, 0]);
  });
  it("rejects malformed control messages", () => {
    expect(() => parseAppMessage("not json")).toThrow();
    expect(() =>
      parseAppMessage(
        JSON.stringify({
          type: "transcript",
          role: "x",
          text: "",
          final: true,
        }),
      ),
    ).toThrow();
    expect(
      parseAppMessage(
        JSON.stringify({
          type: "transcript",
          role: "user",
          text: "hi",
          final: false,
        }),
      ).type,
    ).toBe("transcript");
    expect(() =>
      parseHostMessage(
        JSON.stringify({
          type: "start",
          token: "",
          format: "pcm16",
          sampleRate: 16000,
        }),
      ),
    ).toThrow(/token/);
    expect(() =>
      parseHostMessage(
        JSON.stringify({
          type: "start",
          token: "t",
          format: "pcm16",
          sampleRate: 44100,
        }),
      ),
    ).toThrow();
  });
  it("uses opus only when both sides support it", () => {
    expect(negotiateFormat(["pcm16", "opus"], true)).toBe("opus");
    expect(negotiateFormat(["opus"], false)).toBe("pcm16");
    expect(negotiateFormat(undefined, true)).toBe("pcm16");
  });
});

describe("look-alike origins", () => {
  it("flags near matches and confusables, not other ports on the same host", () => {
    expect(
      lookalikeWarnings("https://paypa1.com", ["https://paypal.com"])[0],
    ).toMatchObject({ kind: "confusable" });
    expect(
      lookalikeWarnings("https://tripz.example", ["https://trips.example"])[0],
    ).toMatchObject({ kind: "near-match" });
    expect(
      lookalikeWarnings("http://localhost:4002", ["http://localhost:4001"]),
    ).toEqual([]);
    expect(
      lookalikeWarnings("https://weather.example", ["https://trips.example"]),
    ).toEqual([]);
  });
  it("shows international hosts as punycode", () => {
    const d = displayHost("https://pаypal.com"); // Cyrillic а
    expect(d.isPunycode).toBe(true);
    expect(d.display.startsWith("xn--")).toBe(true);
    expect(
      lookalikeWarnings("https://pаypal.com", [], "pаypal.com").map(
        (w) => w.kind,
      ),
    ).toContain("punycode");
  });
});

describe("app CSP check", () => {
  const host = "https://frame.example";
  const app = "https://deck.example";
  const good = `default-src 'self'; connect-src 'self' https://api.deck.example wss://api.deck.example; frame-src 'none'; frame-ancestors ${host}`;
  it("accepts a policy no broader than the declared origins", () => {
    expect(checkAppCsp(good, app, ["https://api.deck.example"], host)).toEqual({
      ok: true,
      problems: [],
    });
  });
  it("requires a header, frame-ancestors for the host, and no wildcards", () => {
    expect(checkAppCsp(null, app, [], host).ok).toBe(false);
    expect(checkAppCsp("default-src 'self'", app, [], host).ok).toBe(false);
    expect(
      checkAppCsp(`connect-src *; frame-ancestors ${host}`, app, [], host).ok,
    ).toBe(false);
    expect(
      checkAppCsp(
        `connect-src https://evil.example; frame-ancestors ${host}`,
        app,
        [],
        host,
      ).ok,
    ).toBe(false);
  });
});

describe("installs saved under the old mode name", () => {
  it("reads browser-hosted as frame-hosted", () => {
    const app = appFromCompartment({
      appId: "https://notes.example",
      installedAt: "2026-01-01T00:00:00.000Z",
      retention: { kind: "forever" },
      install: { descriptor: { mode: "browser-hosted" } },
    } as unknown as Parameters<typeof appFromCompartment>[0]);
    expect(app?.descriptor.mode).toBe("frame-hosted");
  });
});
