// App frame Content Security Policy check (spec §8.4). The app MUST send a
// CSP header on its UI documents: `connect-src` / `frame-src` no broader
// than `allowedOrigins`, and `frame-ancestors` including the host origin.

export type Directives = Map<string, string[]>;

export function parseCsp(header: string): Directives {
  const out: Directives = new Map();
  for (const part of header.split(";")) {
    const [name, ...values] = part.trim().split(/\s+/);
    if (!name) continue;
    const key = name.toLowerCase();
    // Per CSP3, only the first occurrence of a directive counts.
    if (!out.has(key)) out.set(key, values);
  }
  return out;
}

export interface CspCheck {
  ok: boolean;
  problems: string[];
}

function sourceAllowed(
  source: string,
  own: string,
  allowed: Set<string>,
): boolean {
  const s = source.replace(/^'|'$/g, "").toLowerCase();
  if (["self", "none"].includes(s)) return true;
  if (source === "'self'" || source === "'none'") return true;
  if (source.includes("*")) return false;
  if (/^(https?|wss?):$/.test(s)) return false; // whole-scheme sources are too broad
  try {
    const u = new URL(
      source.startsWith("ws") ? source.replace(/^ws/, "http") : source,
    );
    return u.origin === own || allowed.has(u.origin);
  } catch {
    return false;
  }
}

/**
 * @param header       the CSP header from the app's entry document, or null
 * @param appOrigin    the origin the document was served from
 * @param allowedOrigins the app's declared `ui.allowedOrigins` (plus its endpoints)
 * @param hostOrigin   BlankFrame's origin
 */
export function checkAppCsp(
  header: string | null,
  appOrigin: string,
  allowedOrigins: string[],
  hostOrigin: string,
): CspCheck {
  if (!header)
    return {
      ok: false,
      problems: ["The app sends no Content-Security-Policy header."],
    };
  const d = parseCsp(header);
  const problems: string[] = [];
  const allowed = new Set(allowedOrigins.map((o) => new URL(o).origin));

  const ancestors = d.get("frame-ancestors");
  if (
    !ancestors ||
    !ancestors.some((a) => a.replace(/\/$/, "") === hostOrigin)
  ) {
    problems.push(`frame-ancestors must include ${hostOrigin}.`);
  }
  for (const name of ["connect-src", "frame-src"]) {
    // A missing directive falls back to default-src, then to "allow anything".
    const sources = d.get(name) ?? d.get("default-src");
    if (!sources) {
      problems.push(`${name} (or default-src) must be set.`);
      continue;
    }
    const broad = sources.filter((s) => !sourceAllowed(s, appOrigin, allowed));
    if (broad.length)
      problems.push(`${name} allows more than declared: ${broad.join(" ")}`);
  }
  return { ok: problems.length === 0, problems };
}
