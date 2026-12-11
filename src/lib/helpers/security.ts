export const DEFAULT_NAME = "lionxstorage";
export const MAX_KEY_LENGTH = 1024;
export const MAX_BULK = 5000;
export const ENC_PREFIX = "lxenc1:";
export const META_PREFIX = "lxmeta:";

const BLOCKED_KEYS = new Set(["__proto__", "prototype", "constructor"]);

export function assertInstanceName(name: string): string {
  if (
    typeof name !== "string" ||
    !/^[a-zA-Z0-9._-]{1,64}$/.test(name) ||
    name === "." ||
    name === ".." ||
    name.indexOf("..") !== -1
  ) {
    throw new Error(
      'Instance name must be 1-64 characters and use letters, numbers, ".", "_", or "-".'
    );
  }
  return name;
}

export function isSafeKey(key: unknown): key is string {
  return (
    typeof key === "string" &&
    key.trim() !== "" &&
    key.length <= MAX_KEY_LENGTH &&
    !BLOCKED_KEYS.has(key)
  );
}

export function assertKey(key: string): void {
  if (!isSafeKey(key)) {
    throw new Error("Invalid key provided.");
  }
}

export function assertSerializable(value: unknown): void {
  if (typeof value === "undefined") {
    throw new Error("Invalid value provided.");
  }
  if (
    typeof value === "function" ||
    typeof value === "symbol" ||
    typeof value === "bigint"
  ) {
    throw new Error("Value must be JSON-serializable.");
  }
}

export function safeParse(text: string): unknown {
  return JSON.parse(text, (key, val) => {
    if (
      key === "__proto__" ||
      key === "constructor" ||
      key === "prototype"
    ) {
      return undefined;
    }
    return val;
  });
}

export function snapshot(value: unknown): unknown {
  if (value === null || typeof value !== "object") return value;
  try {
    return safeParse(JSON.stringify(value));
  } catch (_error) {
    return value;
  }
}

export function toBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    const slice = bytes.subarray(index, index + chunk);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export function fromBase64(value: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(value, "base64"));
  }
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return bytes;
}
