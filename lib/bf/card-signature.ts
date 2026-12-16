// Agent Card signatures (spec §15.1): A2A v1.0 `signatures[]` entries are
// JWS values ({ protected, signature }) over the RFC 8785 canonical JSON of
// the card without its `signatures` field. The verification key comes from
// the `jku` in the protected header, which must be on the card's own
// origin, so a valid signature binds the card to that origin's key.

import {
  compactVerify,
  createLocalJWKSet,
  type JSONWebKeySet,
  type JWK,
} from "jose";

/** RFC 8785 JSON Canonicalization Scheme (for the JSON values cards contain). */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    if (typeof value === "number" && !Number.isFinite(value))
      throw new Error("JCS: non-finite number");
    return JSON.stringify(value);
  }
  if (Array.isArray(value))
    return `[${value.map((v) => canonicalJson(v === undefined ? null : v)).join(",")}]`;
  const keys = Object.keys(value as Record<string, unknown>)
    .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
    .sort();
  return `{${keys.map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`).join(",")}}`;
}

const encoder = new TextEncoder();

function base64url(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function cardSigningPayload(card: Record<string, unknown>): string {
  const { signatures: _omit, ...rest } = card;
  return base64url(encoder.encode(canonicalJson(rest)));
}

export type SignatureStatus =
  | { status: "unsigned" }
  | { status: "valid"; kid?: string }
  | { status: "invalid"; reason: string };

export async function verifyCardSignature(
  card: Record<string, unknown>,
  cardUrl: string,
  fetchJson: (url: string) => Promise<unknown> = async (u) =>
    (await fetch(u)).json(),
): Promise<SignatureStatus> {
  const sigs = Array.isArray(card.signatures)
    ? (card.signatures as { protected?: string; signature?: string }[])
    : [];
  if (!sigs.length) return { status: "unsigned" };
  const payload = cardSigningPayload(card);
  const origin = new URL(cardUrl).origin;
  let lastReason = "no signature verified";
  for (const sig of sigs) {
    try {
      if (!sig.protected || !sig.signature)
        throw new Error("signature entry is incomplete");
      const header = JSON.parse(
        new TextDecoder().decode(base64urlDecode(sig.protected)),
      ) as {
        alg?: string;
        kid?: string;
        jku?: string;
      };
      if (!header.jku) throw new Error("protected header has no jku");
      const jku = new URL(header.jku, cardUrl);
      if (jku.origin !== origin)
        throw new Error("jku is not on the card's origin");
      const jwks = (await fetchJson(jku.toString())) as JSONWebKeySet;
      if (!Array.isArray((jwks as { keys?: JWK[] }).keys))
        throw new Error("jku did not return a JWKS");
      const keySet = createLocalJWKSet(jwks);
      await compactVerify(
        `${sig.protected}.${payload}.${sig.signature}`,
        keySet,
      );
      return { status: "valid", kid: header.kid };
    } catch (e) {
      lastReason = e instanceof Error ? e.message : String(e);
    }
  }
  return { status: "invalid", reason: lastReason };
}

function base64urlDecode(s: string): Uint8Array {
  const b64 =
    s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4);
  const bin = atob(b64);
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}
