// The key hierarchy (docs/data-architecture.md, Phase 3). WebCrypto only.
//
//   unlock method (device key now; passkey or recovery key in Phase 6)
//        └─ wraps the Root Key (256-bit, random)
//             ├─ HKDF → Vault Key          seals vault records
//             ├─ HKDF → Vault id key       hashes vault ids for row keys
//             ├─ HKDF → History Root Key   wraps each compartment's key
//             └─ HKDF → History id key     hashes history ids for row keys
//                        Compartment Key, one per compartment (random)
//
// The Vault Key never opens history and the history keys never open the
// vault. Every key here is non-extractable once in use; the Root Key exists
// as bytes only for the moment it's wrapped or unwrapped.

import { SealError } from "./seal";

export class LockedError extends Error {
  constructor(message = "BlankFrame is locked.") {
    super(message);
  }
}

/** A Root Key, encrypted by one unlock method. */
export interface WrappedRoot {
  method: string;
  iv: Uint8Array;
  ct: ArrayBuffer;
}

/**
 * One way to unlock. Each method wraps the same Root Key, so the data doesn't
 * care which one was used, and Phase 6 can add passkeys without touching it.
 */
export interface UnlockProvider {
  readonly method: string;
  /** The key that encrypts the Root Key for this method. */
  wrappingKey(): Promise<CryptoKey>;
}

/** Where the key material lives: the frame's own small key/value database. */
export interface KeyStore {
  get<T>(key: string): Promise<T | undefined>;
  set(key: string, value: unknown): Promise<void>;
}

/**
 * The device key: a non-extractable AES-GCM key kept by this browser. It
 * unlocks automatically (decision 3.2). Its bytes can't be read by script,
 * but the browser keeps it in the same profile folder as the data.
 */
export class DeviceKeyUnlock implements UnlockProvider {
  readonly method = "device";
  constructor(private keys: KeyStore) {}
  async wrappingKey(): Promise<CryptoKey> {
    const held = await this.keys.get<CryptoKey>("deviceKey");
    if (held) return held;
    const key = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    await this.keys.set("deviceKey", key);
    return key;
  }
}

/** For tests: an unlock method whose key exists only in memory. */
export class MockUnlock implements UnlockProvider {
  readonly method: string;
  private key?: Promise<CryptoKey>;
  constructor(method = "mock") {
    this.method = method;
  }
  wrappingKey(): Promise<CryptoKey> {
    this.key ??= crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    );
    return this.key;
  }
}

const enc = new TextEncoder();
const SALT = enc.encode("blankframe/keys/1");

const derive = (
  root: CryptoKey,
  info: string,
  alg: AesKeyGenParams | HmacKeyGenParams,
  usages: KeyUsage[],
) =>
  crypto.subtle.deriveKey(
    { name: "HKDF", hash: "SHA-256", salt: SALT, info: enc.encode(info) },
    root,
    alg,
    false,
    usages,
  );

const HMAC: HmacKeyGenParams = { name: "HMAC", hash: "SHA-256", length: 256 };

interface Unlocked {
  vault: CryptoKey;
  vaultIds: CryptoKey;
  historyRoot: CryptoKey;
  historyIds: CryptoKey;
}

/** The keys in use while BlankFrame is unlocked. `lock()` forgets them. */
export class KeyRing {
  private keys?: Unlocked;
  /** Compartment keys already unwrapped, by compartment id. */
  private compartments = new Map<string, CryptoKey>();

  private constructor(private store: KeyStore) {}

  /**
   * Unlocks with one method. The first time anything is unlocked, a Root Key
   * is made and wrapped for that method. A method that isn't set up can't
   * make a new one over existing data: that would look like an empty profile.
   */
  static async unlock(store: KeyStore, method: UnlockProvider) {
    const ring = new KeyRing(store);
    await ring.unlock(method);
    return ring;
  }

  async unlock(method: UnlockProvider) {
    const roots = (await this.store.get<WrappedRoot[]>("roots")) ?? [];
    const wrapping = await method.wrappingKey();
    const mine = roots.find((r) => r.method === method.method);
    let bytes: Uint8Array<ArrayBuffer>;
    if (mine) {
      try {
        bytes = new Uint8Array(
          await crypto.subtle.decrypt(
            { name: "AES-GCM", iv: mine.iv as Uint8Array<ArrayBuffer> },
            wrapping,
            mine.ct,
          ),
        );
      } catch {
        throw new LockedError("That didn't unlock BlankFrame.");
      }
    } else if (roots.length) {
      throw new LockedError(
        `Unlocking with "${method.method}" isn't set up on this device.`,
      );
    } else {
      bytes = crypto.getRandomValues(new Uint8Array(32));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const ct = await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        wrapping,
        bytes,
      );
      await this.store.set("roots", [{ method: method.method, iv, ct }]);
    }
    const root = await crypto.subtle.importKey("raw", bytes, "HKDF", false, [
      "deriveKey",
    ]);
    bytes.fill(0);
    this.keys = {
      vault: await derive(
        root,
        "bf/vault/1",
        { name: "AES-GCM", length: 256 },
        ["encrypt", "decrypt"],
      ),
      vaultIds: await derive(root, "bf/vault-ids/1", HMAC, ["sign"]),
      historyRoot: await derive(
        root,
        "bf/history-root/1",
        { name: "AES-KW", length: 256 },
        ["wrapKey", "unwrapKey"],
      ),
      historyIds: await derive(root, "bf/history-ids/1", HMAC, ["sign"]),
    };
  }

  get locked() {
    return !this.keys;
  }

  /** Forgets every key in use. Nothing can be read until the next unlock. */
  lock() {
    this.keys = undefined;
    this.compartments.clear();
  }

  private need(): Unlocked {
    if (!this.keys) throw new LockedError();
    return this.keys;
  }

  get vaultKey() {
    return this.need().vault;
  }
  get vaultIdKey() {
    return this.need().vaultIds;
  }
  get historyIdKey() {
    return this.need().historyIds;
  }

  /** A new compartment key, wrapped for storage. The plain key is never kept. */
  async newCompartmentKey(compartment: string): Promise<ArrayBuffer> {
    const key = await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      true,
      ["encrypt", "decrypt"],
    );
    const wrapped = await crypto.subtle.wrapKey(
      "raw",
      key,
      this.need().historyRoot,
      "AES-KW",
    );
    this.compartments.set(compartment, await this.unwrap(wrapped));
    return wrapped;
  }

  /** A compartment's key from its wrapped copy, non-extractable. */
  async compartmentKey(
    compartment: string,
    wrapped: ArrayBuffer | undefined,
  ): Promise<CryptoKey> {
    const held = this.compartments.get(compartment);
    if (held) return held;
    this.need();
    if (!wrapped) throw new SealError("This app's key is gone.");
    const key = await this.unwrap(wrapped);
    this.compartments.set(compartment, key);
    return key;
  }

  /** Destroying a compartment's key: it's forgotten here; the caller deletes the stored copy. */
  forgetCompartment(compartment: string) {
    this.compartments.delete(compartment);
  }

  private async unwrap(wrapped: ArrayBuffer) {
    try {
      return await crypto.subtle.unwrapKey(
        "raw",
        wrapped,
        this.need().historyRoot,
        "AES-KW",
        { name: "AES-GCM", length: 256 },
        false,
        ["encrypt", "decrypt"],
      );
    } catch (e) {
      if (e instanceof LockedError) throw e;
      throw new SealError("This app's key doesn't open.");
    }
  }
}
