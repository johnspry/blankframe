// Host audio capture (spec §9.2–9.3). The frame owns the microphone; apps
// only receive audio, over `bf-audio/0`, after `audio.input` is granted.

import {
  BF_AUDIO_SUBPROTOCOL,
  PCM16_SAMPLE_RATE,
  Pcm16Framer,
  downsampleTo16k,
  parseAppMessage,
  rms,
  type AppToHost,
  type HostToApp,
} from "@/lib/bf/audio";

export interface CaptureCallbacks {
  onTranscript?: (t: Extract<AppToHost, { type: "transcript" }>) => void;
  onLevel?: (level: number) => void;
  onStop?: (reason: string) => void;
  onError?: (message: string) => void;
  onOutput?: (chunk: ArrayBuffer) => void;
}

export interface CaptureOptions {
  url: string;
  token: string;
  threadId: string;
  locale?: string;
  silenceTimeoutSec: number;
}

export class AudioCapture {
  private ws?: WebSocket;
  private ctx?: AudioContext;
  private stream?: MediaStream;
  private node?: ScriptProcessorNode;
  private framer = new Pcm16Framer();
  private lastSound = Date.now();
  private silenceTimer?: ReturnType<typeof setInterval>;
  private paused = false;
  private stopped = false;
  readonly sessionId = crypto.randomUUID();
  framesSent = 0;

  constructor(
    private opts: CaptureOptions,
    private cb: CaptureCallbacks,
  ) {}

  async start() {
    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true },
    });
    const ws = new WebSocket(this.opts.url, BF_AUDIO_SUBPROTOCOL);
    ws.binaryType = "arraybuffer";
    this.ws = ws;
    await new Promise<void>((resolve, reject) => {
      ws.onopen = () => resolve();
      ws.onerror = () =>
        reject(new Error("Could not connect to the app's audio endpoint."));
    });
    // The token travels in the first message, never in the URL (spec §9.3).
    this.sendControl({
      type: "start",
      token: this.opts.token,
      threadId: this.opts.threadId,
      sessionId: this.sessionId,
      format: "pcm16",
      sampleRate: PCM16_SAMPLE_RATE,
      channels: 1,
      locale: this.opts.locale,
    });
    ws.onmessage = (ev) => {
      if (typeof ev.data !== "string") {
        this.cb.onOutput?.(ev.data as ArrayBuffer);
        return;
      }
      try {
        const msg = parseAppMessage(ev.data);
        if (msg.type === "transcript") this.cb.onTranscript?.(msg);
        if (msg.type === "error") {
          this.cb.onError?.(msg.message);
          void this.stop("app");
        }
      } catch (e) {
        this.cb.onError?.((e as Error).message);
      }
    };
    ws.onclose = () => {
      if (!this.stopped) void this.stop("app");
    };

    this.ctx = new AudioContext();
    const source = this.ctx.createMediaStreamSource(this.stream);
    // ScriptProcessorNode is deprecated but universally available; an
    // AudioWorklet version is a drop-in later.
    this.node = this.ctx.createScriptProcessor(4096, 1, 1);
    const rate = this.ctx.sampleRate;
    this.node.onaudioprocess = (e) => {
      if (this.paused || this.stopped || ws.readyState !== WebSocket.OPEN)
        return;
      const input = e.inputBuffer.getChannelData(0);
      const level = rms(input);
      this.cb.onLevel?.(level);
      if (level > 0.01) this.lastSound = Date.now();
      for (const frame of this.framer.push(downsampleTo16k(input, rate))) {
        ws.send(frame);
        this.framesSent += 1;
      }
    };
    source.connect(this.node);
    this.node.connect(this.ctx.destination);
    this.silenceTimer = setInterval(() => {
      if (Date.now() - this.lastSound > this.opts.silenceTimeoutSec * 1000)
        void this.stop("silence");
    }, 1000);
  }

  private sendControl(msg: HostToApp) {
    if (this.ws?.readyState === WebSocket.OPEN)
      this.ws.send(JSON.stringify(msg));
  }

  pause() {
    this.paused = true;
    this.sendControl({ type: "pause" });
  }

  resume() {
    this.paused = false;
    this.lastSound = Date.now();
    this.sendControl({ type: "resume" });
  }

  async stop(reason: "user" | "app" | "frame" | "silence" | "hidden") {
    if (this.stopped) return;
    this.stopped = true;
    if (this.silenceTimer) clearInterval(this.silenceTimer);
    this.sendControl({ type: "stop", reason });
    this.node?.disconnect();
    this.stream?.getTracks().forEach((t) => t.stop());
    await this.ctx?.close().catch(() => {});
    this.ws?.close();
    this.cb.onStop?.(reason);
  }
}
