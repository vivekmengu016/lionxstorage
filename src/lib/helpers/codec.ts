import { SetOptions } from "../types";
import { errorMessage, noop } from "./async";
import {
  ENC_PREFIX,
  META_PREFIX,
  assertSerializable,
  fromBase64,
  safeParse,
  toBase64,
} from "./security";

export const EXPIRED = Symbol("lionxstorage.expired");

function expiryTime(options?: SetOptions): number | undefined {
  if (!options) return undefined;
  let expiresAt: number | undefined;
  if (options.ttl !== undefined) {
    if (typeof options.ttl !== "number" || !Number.isFinite(options.ttl) || options.ttl <= 0) {
      throw new Error("ttl must be a positive number of milliseconds.");
    }
    expiresAt = Date.now() + options.ttl;
  }
  if (options.expires !== undefined) {
    const date =
      options.expires instanceof Date ? options.expires : new Date(options.expires);
    const time = date.getTime();
    if (Number.isNaN(time)) throw new Error("expires must be a valid Date.");
    expiresAt = expiresAt === undefined ? time : Math.min(expiresAt, time);
  }
  return expiresAt;
}

export function packValue(value: unknown, options?: SetOptions): string {
  assertSerializable(value);
  let text: string;
  try {
    text = JSON.stringify(value);
  } catch (error) {
    throw new Error(`Value must be JSON-serializable. ${errorMessage(error)}`);
  }
  if (text === undefined) {
    throw new Error("Value must be JSON-serializable.");
  }
  const expiresAt = expiryTime(options);
  if (expiresAt === undefined) return text;
  return META_PREFIX + JSON.stringify({ v: value, e: expiresAt });
}

export function unpackValue(raw: string): unknown {
  if (raw.startsWith(META_PREFIX)) {
    const packed = safeParse(raw.slice(META_PREFIX.length)) as { v?: unknown; e?: number };
    if (!packed || typeof packed !== "object" || !("v" in packed)) {
      throw new Error("Stored value is corrupt.");
    }
    if (typeof packed.e === "number" && Date.now() > packed.e) return EXPIRED;
    return packed.v;
  }
  try {
    return safeParse(raw);
  } catch (_error) {
    return raw;
  }
}

function encodeText(value: string): BufferSource {
  const Encoder = (globalThis as { TextEncoder?: new () => { encode(input: string): BufferSource } })
    .TextEncoder;
  if (typeof Encoder !== "function") {
    throw new Error("TextEncoder is not available in this environment.");
  }
  return new Encoder().encode(value);
}

function decodeText(value: BufferSource): string {
  const Decoder = (globalThis as { TextDecoder?: new () => { decode(input: BufferSource): string } })
    .TextDecoder;
  if (typeof Decoder !== "function") {
    throw new Error("TextDecoder is not available in this environment.");
  }
  return new Decoder().decode(value);
}

async function deriveKey(secret: string, instanceName: string): Promise<CryptoKey> {
  if (typeof crypto === "undefined" || !crypto.subtle) {
    throw new Error(
      "Web Crypto is required for encryption and is not available in this environment."
    );
  }
  const material = await crypto.subtle.importKey(
    "raw",
    encodeText(secret),
    "PBKDF2",
    false,
    ["deriveKey"]
  );
  return crypto.subtle.deriveKey(
    {
      name: "PBKDF2",
      salt: new TextEncoder().encode(`lionxstorage.v1:${instanceName}`),
      iterations: 120000,
      hash: "SHA-256",
    },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}

export class ValueCodec {
  readonly async: boolean;
  private secret?: string;
  private keyPromise: Promise<CryptoKey> | null = null;

  constructor(
    secret: string | undefined,
    private readonly instanceName: string
  ) {
    this.secret = secret && secret.length > 0 ? secret : undefined;
    if (secret !== undefined && secret.length === 0) {
      throw new Error("Encryption secret cannot be empty.");
    }
    this.async = !!this.secret;
  }

  prepare(): Promise<void> {
    if (!this.secret) return Promise.resolve();
    return this.key().then(noop);
  }

  destroy(): void {
    this.secret = undefined;
    this.keyPromise = null;
  }

  encode(value: unknown, options?: SetOptions): string | Promise<string> {
    const packed = packValue(value, options);
    if (!this.secret) return packed;
    return this.encrypt(packed);
  }

  decode(raw: string | null): unknown | Promise<unknown> {
    if (raw === null) return null;
    if (raw.startsWith(ENC_PREFIX)) {
      if (!this.secret) {
        throw new Error("Data is encrypted. Provide the same secret to read it.");
      }
      return this.decrypt(raw).then((plain) => unpackValue(plain));
    }
    return unpackValue(raw);
  }

  private key(): Promise<CryptoKey> {
    if (!this.secret) return Promise.reject(new Error("Missing encryption secret."));
    if (!this.keyPromise) {
      const secret = this.secret;
      this.keyPromise = deriveKey(secret, this.instanceName).catch((error) => {
        this.keyPromise = null;
        throw error;
      });
    }
    return this.keyPromise;
  }

  private async encrypt(plain: string): Promise<string> {
    const key = await this.key();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const cipher = new Uint8Array(
      await crypto.subtle.encrypt(
        { name: "AES-GCM", iv },
        key,
        encodeText(plain)
      )
    );
    const merged = new Uint8Array(iv.length + cipher.length);
    merged.set(iv, 0);
    merged.set(cipher, iv.length);
    return ENC_PREFIX + toBase64(merged);
  }

  private async decrypt(payload: string): Promise<string> {
    try {
      const bytes = fromBase64(payload.slice(ENC_PREFIX.length));
      if (bytes.length <= 12) throw new Error("Stored value is corrupt.");
      const key = await this.key();
      const plain = await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: bytes.subarray(0, 12) as BufferSource },
        key,
        bytes.subarray(12) as BufferSource
      );
      return decodeText(plain);
    } catch (error) {
      if (error instanceof Error && error.message === "Stored value is corrupt.") throw error;
      throw new Error("Failed to decrypt value. Check the secret and instance name.");
    }
  }
}
