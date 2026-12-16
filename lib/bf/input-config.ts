// How a service may place and style BlankFrame's input bar. The frame draws
// the bar and it is always there: a service can move it, resize it and restyle
// it, within these limits, but can't hide it or make it unreadable.

export interface InputBarTheme {
  background?: string;
  foreground?: string;
  border?: string;
  accent?: string;
  accentForeground?: string;
  radius?: number;
}

export interface InputBarConfig {
  placement?: { x?: "left" | "center" | "right"; y?: "top" | "bottom" };
  width?: number;
  placeholder?: string;
  /** Things people could say to this service. */
  suggestions?: string[];
  theme?: InputBarTheme;
}

/** The colours of the chat page BlankFrame draws for a Level 0 or Level 1 service. */
export interface PageTheme {
  background: string;
  foreground: string;
  muted?: string;
  border?: string;
}

export const INPUT_BAR_MIN_WIDTH = 320;
export const INPUT_BAR_MAX_WIDTH = 960;
/** Text and controls on the bar must stay readable: WCAG AA for normal text. */
export const INPUT_BAR_MIN_CONTRAST = 4.5;

const HEX = /^#[0-9a-f]{6}$/i;

function luminance(hex: string) {
  const channel = (i: number) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const hex = (v: unknown) =>
  typeof v === "string" && HEX.test(v) ? v : undefined;

/** A page theme has to stay readable, or it's ignored. */
export function sanitisePageTheme(raw: unknown): PageTheme | undefined {
  if (!raw || typeof raw !== "object") return undefined;
  const r = raw as Record<string, unknown>;
  const background = hex(r.background);
  const foreground = hex(r.foreground);
  if (
    !background ||
    !foreground ||
    contrast(background, foreground) < INPUT_BAR_MIN_CONTRAST
  )
    return undefined;
  const muted = hex(r.muted);
  const border = hex(r.border);
  return {
    background,
    foreground,
    ...(muted && contrast(background, muted) >= INPUT_BAR_MIN_CONTRAST
      ? { muted }
      : {}),
    ...(border ? { border } : {}),
  };
}

/** Keeps only what's valid. Colours that would leave the bar unreadable are dropped as a pair. */
export function sanitiseInputConfig(raw: unknown): InputBarConfig {
  if (!raw || typeof raw !== "object") return {};
  const r = raw as Record<string, unknown>;
  const out: InputBarConfig = {};

  const p = r.placement as { x?: unknown; y?: unknown } | undefined;
  if (p && typeof p === "object") {
    const x =
      p.x === "left" || p.x === "center" || p.x === "right" ? p.x : undefined;
    const y = p.y === "top" || p.y === "bottom" ? p.y : undefined;
    if (x || y) out.placement = { x, y };
  }
  if (typeof r.width === "number" && Number.isFinite(r.width)) {
    out.width = Math.min(
      INPUT_BAR_MAX_WIDTH,
      Math.max(INPUT_BAR_MIN_WIDTH, Math.round(r.width)),
    );
  }
  if (typeof r.placeholder === "string") {
    // eslint-disable-next-line no-control-regex
    const text = r.placeholder
      .replace(/[\u0000-\u001f\u007f]/g, " ")
      .trim()
      .slice(0, 80);
    if (text) out.placeholder = text;
  }

  if (Array.isArray(r.suggestions)) {
    const list = r.suggestions
      .filter((x): x is string => typeof x === "string" && x.trim().length > 0)
      .map((x) => x.trim().slice(0, 60))
      .slice(0, 4);
    if (list.length) out.suggestions = list;
  }

  const t = r.theme as Record<string, unknown> | undefined;
  if (t && typeof t === "object") {
    const theme: InputBarTheme = {};
    const background = hex(t.background);
    const foreground = hex(t.foreground);
    if (
      background &&
      foreground &&
      contrast(background, foreground) >= INPUT_BAR_MIN_CONTRAST
    ) {
      theme.background = background;
      theme.foreground = foreground;
      const border = hex(t.border);
      if (border) theme.border = border;
    }
    const accent = hex(t.accent);
    const accentForeground = hex(t.accentForeground);
    if (
      accent &&
      accentForeground &&
      contrast(accent, accentForeground) >= INPUT_BAR_MIN_CONTRAST
    ) {
      theme.accent = accent;
      theme.accentForeground = accentForeground;
    }
    if (typeof t.radius === "number" && Number.isFinite(t.radius))
      theme.radius = Math.min(32, Math.max(0, t.radius));
    if (Object.keys(theme).length) out.theme = theme;
  }
  return out;
}
