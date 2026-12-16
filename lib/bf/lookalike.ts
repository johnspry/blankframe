// Lookalike-domain checks (spec §15.1). There's no registry, so the install
// screen has to catch "nightdeck.example" vs "nightdeсk.example" (Cyrillic с)
// and near-misses of apps the user already has.

// Common confusables folded to a Latin skeleton (subset of Unicode TR39).
const CONFUSABLES: Record<string, string> = {
  а: "a",
  е: "e",
  о: "o",
  р: "p",
  с: "c",
  у: "y",
  х: "x",
  і: "i",
  ј: "j",
  ѕ: "s",
  ԁ: "d",
  ӏ: "l",
  ɡ: "g",
  ο: "o",
  α: "a",
  ν: "v",
  τ: "t",
  ι: "i",
  κ: "k",
  "0": "o",
  "1": "l",
  "5": "s",
};

export function skeleton(host: string): string {
  return [...host.toLowerCase()]
    .map((ch) => CONFUSABLES[ch] ?? ch)
    .join("")
    .replace(/rn/g, "m")
    .replace(/vv/g, "w");
}

function levenshtein(a: string, b: string): number {
  const dp = Array.from({ length: a.length + 1 }, (_, i) => [
    i,
    ...Array(b.length).fill(0),
  ]);
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

export interface HostDisplay {
  /** The host as it must be shown: punycode (`xn--`) whenever it isn't plain ASCII. */
  display: string;
  isPunycode: boolean;
}

/** `new URL()` already gives the ASCII (punycode) form of the host. */
export function displayHost(url: string): HostDisplay {
  const host = new URL(url).host;
  return {
    display: host,
    isPunycode: host.split(".").some((l) => l.startsWith("xn--")),
  };
}

export interface LookalikeWarning {
  kind: "punycode" | "confusable" | "near-match";
  similarTo?: string;
}

/**
 * Compares a candidate origin with the user's installed origins. `unicodeHost`
 * is the host as the user typed it (before punycode), when known.
 */
export function lookalikeWarnings(
  candidateUrl: string,
  installedOrigins: string[],
  unicodeHost?: string,
): LookalikeWarning[] {
  const warnings: LookalikeWarning[] = [];
  const { isPunycode } = displayHost(candidateUrl);
  if (isPunycode) warnings.push({ kind: "punycode" });
  // Compare host names only: the same name on another port is the same
  // party's server, not a look-alike.
  const candidateName = new URL(candidateUrl).hostname;
  const candidateSkeleton = skeleton(
    unicodeHost?.replace(/:\d+$/, "") ?? candidateName,
  );
  for (const origin of installedOrigins) {
    const otherUrl = new URL(origin);
    const other = otherUrl.host;
    if (otherUrl.hostname === candidateName) continue;
    const otherSkeleton = skeleton(otherUrl.hostname);
    if (otherSkeleton === candidateSkeleton) {
      warnings.push({ kind: "confusable", similarTo: other });
    } else if (levenshtein(otherSkeleton, candidateSkeleton) <= 1) {
      warnings.push({ kind: "near-match", similarTo: other });
    }
  }
  return warnings;
}
