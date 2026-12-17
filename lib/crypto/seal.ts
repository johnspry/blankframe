// Sealing one record (docs/data-architecture.md, Phase 3). Each record is
// AES-GCM encrypted on its own, padded to a size bucket so its length doesn't
// show. What it is and where it belongs (domain, store, compartment, id and
// revision) is bound in as additional data, so a sealed record can't be
// swapped into another compartment or store, or rolled back to an older
// revision, without failing to open.
//
// A stored row shows only a keyed hash of the id, the compartment, the
// revision and the ciphertext (decision 3.3). The same format is what the
// locked copy would upload (Phase 4).

export const SEAL_FORMAT = 1;

/** Where a record belongs. All of it is checked when the record is opened. */
export interface SealContext {
  domain: "vault" | "history";
  store: string;
  id: string;
  rev: number;
  compartment?: string;
}

/** A record as it's stored on disk. */
export interface SealedRow {
  /** A keyed hash of the record's id: lookups work, the id doesn't show. */
  key: string;
  /** History only: which compartment's key opens it. */
  compartment?: string;
  rev: number;
  v: typeof SEAL_FORMAT;
  iv: Uint8Array;
  ct: ArrayBuffer;
}

export class SealError extends Error {
  constructor(message = "This record can't be opened.") {
    super(message);
  }
}

const enc = new TextEncoder();
const dec = new TextDecoder();

/** Bucket sizes for the padded plaintext: 256 B, 1 KB, 4 KB, 16 KB, then 16 KB steps. */
const BUCKETS = [256, 1024, 4096, 16384];
const STEP = 16384;

export function paddedSize(n: number): number {
  for (const b of BUCKETS) if (n <= b) return b;
  return Math.ceil(n / STEP) * STEP;
}

/** A 4-byte length, the bytes, then zeros up to the bucket. */
export function pad(data: Uint8Array): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(paddedSize(data.length + 4));
  new DataView(out.buffer).setUint32(0, data.length);
  out.set(data, 4);
  return out;
}

export function unpad(padded: Uint8Array): Uint8Array {
  if (padded.length < 4) throw new SealError();
  const n = new DataView(
    padded.buffer,
    padded.byteOffset,
    padded.byteLength,
  ).getUint32(0);
  if (n > padded.length - 4) throw new SealError();
  return padded.subarray(4, 4 + n);
}

const additionalData = (c: SealContext) =>
  enc.encode(
    JSON.stringify([
      "bf-seal",
      SEAL_FORMAT,
      c.domain,
      c.store,
      c.compartment ?? "",
      c.id,
      c.rev,
    ]),
  );

export async function seal(
  key: CryptoKey,
  ctx: SealContext,
  value: unknown,
  rowKey: string,
): Promise<SealedRow> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv, additionalData: additionalData(ctx) },
    key,
    pad(enc.encode(JSON.stringify(value))),
  );
  return {
    key: rowKey,
    ...(ctx.compartment !== undefined && { compartment: ctx.compartment }),
    rev: ctx.rev,
    v: SEAL_FORMAT,
    iv,
    ct,
  };
}

/**
 * Opens a sealed row. The caller says what it expects (the id it looked up,
 * the domain, store and compartment); the revision comes from the row and is
 * checked by the encryption, so changing it on disk makes the row unreadable.
 */
export async function open<T>(
  key: CryptoKey,
  ctx: Omit<SealContext, "rev">,
  row: SealedRow,
): Promise<T> {
  if (row.v !== SEAL_FORMAT) throw new SealError("Unknown record format.");
  if ((row.compartment ?? "") !== (ctx.compartment ?? ""))
    throw new SealError();
  let plain: ArrayBuffer;
  try {
    plain = await crypto.subtle.decrypt(
      {
        name: "AES-GCM",
        iv: row.iv as Uint8Array<ArrayBuffer>,
        additionalData: additionalData({ ...ctx, rev: row.rev }),
      },
      key,
      row.ct,
    );
  } catch {
    throw new SealError();
  }
  return JSON.parse(dec.decode(unpad(new Uint8Array(plain)))) as T;
}

const b64url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

/** The row key for an id: HMAC-SHA-256 over the store and id, 128 bits. */
export async function blindId(
  idKey: CryptoKey,
  store: string,
  id: string,
): Promise<string> {
  const mac = await crypto.subtle.sign(
    "HMAC",
    idKey,
    enc.encode(`${store}\u0000${id}`),
  );
  return b64url(new Uint8Array(mac, 0, 16));
}
