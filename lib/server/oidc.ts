// Mock OpenID Provider (spec §10.1), mock phase only. Keys are generated per
// server process and kept in memory. A real deployment needs persistent,
// rotated keys and a real sign-in (passkeys) behind the authorization
// endpoint; this stand-in issues tokens directly to the host page.

import { createHmac, randomBytes } from "node:crypto";
import {
  exportJWK,
  generateKeyPair,
  SignJWT,
  type JWK,
  type CryptoKey,
} from "jose";

interface KeyState {
  privateKey: CryptoKey;
  publicJwk: JWK;
  kid: string;
  pairwiseSecret: Buffer;
}

const g = globalThis as unknown as { __bfOidcKeys?: Promise<KeyState> };

export function keys(): Promise<KeyState> {
  g.__bfOidcKeys ??= (async () => {
    const { privateKey, publicKey } = await generateKeyPair("ES256", {
      extractable: true,
    });
    const kid = randomBytes(8).toString("hex");
    const publicJwk = {
      ...(await exportJWK(publicKey)),
      kid,
      alg: "ES256",
      use: "sig",
    };
    return { privateKey, publicJwk, kid, pairwiseSecret: randomBytes(32) };
  })();
  return g.__bfOidcKeys;
}

/** A different, stable subject per app origin, so apps can't link users (OIDC pairwise). */
export async function pairwiseSubject(
  accountId: string,
  appOrigin: string,
): Promise<string> {
  const { pairwiseSecret } = await keys();
  return createHmac("sha256", pairwiseSecret)
    .update(`${accountId}\n${appOrigin}`)
    .digest("base64url");
}

export interface IssueRequest {
  kind: "oidc" | "install";
  appOrigin: string;
  scopes: string[];
  /** OIDC only: the mock account id. */
  accountId?: string;
  /** Install tokens only: the anonymous per-install subject. */
  installSubject?: string;
  claims?: Record<string, string>;
}

export async function issueToken(
  issuer: string,
  req: IssueRequest,
): Promise<{ token: string; expiresAt: number }> {
  const { privateKey, kid } = await keys();
  const ttl = 10 * 60;
  const sub =
    req.kind === "oidc"
      ? await pairwiseSubject(req.accountId ?? "", req.appOrigin)
      : `install:${req.installSubject ?? ""}`;
  const jwt = new SignJWT({
    scope: req.scopes.join(" "),
    token_use: req.kind,
    ...req.claims,
  })
    .setProtectedHeader({ alg: "ES256", kid, typ: "at+jwt" })
    .setIssuer(issuer)
    .setAudience(req.appOrigin)
    .setSubject(sub)
    .setIssuedAt()
    .setExpirationTime(`${ttl}s`);
  return {
    token: await jwt.sign(privateKey),
    expiresAt: Date.now() + ttl * 1000,
  };
}
