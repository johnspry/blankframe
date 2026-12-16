// `bf-audio/0` (spec §9.3): WebSocket, JSON control messages in text frames,
// audio in binary frames. PCM16 16 kHz mono is the required baseline.

export const BF_AUDIO_SUBPROTOCOL = "bf-audio.v0";
export const PCM16_SAMPLE_RATE = 16000;
export const FRAME_MS = 20;
export const PCM16_SAMPLES_PER_FRAME = (PCM16_SAMPLE_RATE * FRAME_MS) / 1000; // 320
export const PCM16_BYTES_PER_FRAME = PCM16_SAMPLES_PER_FRAME * 2; // 640

export type AudioFormat = "pcm16" | "opus";

export type HostToApp =
  | {
      type: "start";
      token: string;
      threadId: string;
      sessionId: string;
      format: AudioFormat;
      sampleRate: number;
      channels: 1;
      locale?: string;
    }
  | { type: "pause" }
  | { type: "resume" }
  | { type: "interrupt" }
  | { type: "stop"; reason: "user" | "app" | "frame" | "silence" | "hidden" };

export type AppToHost =
  | { type: "ready"; format?: AudioFormat }
  | {
      type: "transcript";
      role: "user" | "assistant";
      text: string;
      final: boolean;
    }
  | { type: "output.start"; format?: AudioFormat }
  | { type: "output.end" }
  | { type: "error"; code: string; message: string };

const APP_TYPES = new Set([
  "ready",
  "transcript",
  "output.start",
  "output.end",
  "error",
]);

/** Parses an app → host text frame. Anything malformed is rejected, not guessed at. */
export function parseAppMessage(text: string): AppToHost {
  let msg: unknown;
  try {
    msg = JSON.parse(text);
  } catch {
    throw new Error("bf-audio: control frame is not JSON");
  }
  if (
    typeof msg !== "object" ||
    msg === null ||
    !APP_TYPES.has((msg as { type?: string }).type ?? "")
  ) {
    throw new Error("bf-audio: unknown control message");
  }
  const m = msg as AppToHost;
  if (m.type === "transcript") {
    if (
      (m.role !== "user" && m.role !== "assistant") ||
      typeof m.text !== "string" ||
      typeof m.final !== "boolean"
    ) {
      throw new Error("bf-audio: malformed transcript message");
    }
  }
  if (
    m.type === "error" &&
    (typeof m.code !== "string" || typeof m.message !== "string")
  ) {
    throw new Error("bf-audio: malformed error message");
  }
  return m;
}

const HOST_TYPES = new Set(["start", "pause", "resume", "interrupt", "stop"]);

export function parseHostMessage(text: string): HostToApp {
  const msg = JSON.parse(text) as HostToApp;
  if (!HOST_TYPES.has(msg?.type))
    throw new Error("bf-audio: unknown control message");
  if (msg.type === "start") {
    if (typeof msg.token !== "string" || !msg.token)
      throw new Error("bf-audio: start needs a token");
    if (msg.format !== "pcm16" && msg.format !== "opus")
      throw new Error("bf-audio: unsupported format");
    if (msg.format === "pcm16" && msg.sampleRate !== PCM16_SAMPLE_RATE)
      throw new Error("bf-audio: pcm16 must be 16 kHz");
  }
  return msg;
}

/** Picks the format: opus only if both sides declare it, else the pcm16 baseline. */
export function negotiateFormat(
  appFormats: string[] | undefined,
  hostSupportsOpus: boolean,
): AudioFormat {
  const appOpus = (appFormats ?? []).some((f) =>
    f.toLowerCase().includes("opus"),
  );
  return appOpus && hostSupportsOpus ? "opus" : "pcm16";
}

/** Downsamples mono float audio to 16 kHz by averaging (good enough for speech). */
export function downsampleTo16k(
  input: Float32Array,
  inputRate: number,
): Float32Array {
  if (inputRate === PCM16_SAMPLE_RATE) return input;
  if (inputRate < PCM16_SAMPLE_RATE)
    throw new Error("bf-audio: input rate below 16 kHz");
  const ratio = inputRate / PCM16_SAMPLE_RATE;
  const outLength = Math.floor(input.length / ratio);
  const out = new Float32Array(outLength);
  for (let i = 0; i < outLength; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j++) sum += input[j];
    out[i] = sum / Math.max(1, end - start);
  }
  return out;
}

/** Float [-1, 1] → little-endian signed 16-bit PCM. */
export function floatToPcm16(input: Float32Array): ArrayBuffer {
  const buf = new ArrayBuffer(input.length * 2);
  const view = new DataView(buf);
  for (let i = 0; i < input.length; i++) {
    const s = Math.max(-1, Math.min(1, input[i]));
    view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return buf;
}

/** Splits a stream of 16 kHz samples into exact 20 ms frames, keeping the remainder. */
export class Pcm16Framer {
  private pending = new Float32Array(0);

  push(samples: Float32Array): ArrayBuffer[] {
    const all = new Float32Array(this.pending.length + samples.length);
    all.set(this.pending);
    all.set(samples, this.pending.length);
    const frames: ArrayBuffer[] = [];
    let offset = 0;
    while (all.length - offset >= PCM16_SAMPLES_PER_FRAME) {
      frames.push(
        floatToPcm16(all.subarray(offset, offset + PCM16_SAMPLES_PER_FRAME)),
      );
      offset += PCM16_SAMPLES_PER_FRAME;
    }
    this.pending = all.slice(offset);
    return frames;
  }
}

/** Root-mean-square level of a frame, 0..1, for the frame's level meter and silence timer. */
export function rms(samples: Float32Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const s of samples) sum += s * s;
  return Math.sqrt(sum / samples.length);
}
