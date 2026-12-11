import { errorCode } from "./async";
import { loadNodeModule } from "./env";

export async function sha256(value: string): Promise<string> {
  const Encoder = (globalThis as { TextEncoder?: new () => { encode(input: string): BufferSource } })
    .TextEncoder;
  if (typeof Encoder !== "function") {
    throw new Error("TextEncoder is not available in this environment.");
  }
  const data = new Encoder().encode(value);
  if (typeof crypto !== "undefined" && crypto.subtle) {
    const digest = await crypto.subtle.digest("SHA-256", data);
    return hex(new Uint8Array(digest));
  }
  const nodeCrypto = loadNodeModule("crypto");
  return nodeCrypto.createHash("sha256").update(value).digest("hex");
}

function hex(bytes: Uint8Array): string {
  let text = "";
  for (let index = 0; index < bytes.length; index += 1) {
    text += bytes[index].toString(16).padStart(2, "0");
  }
  return text;
}

export function assertInsideDirectory(root: string, file: string, separator: string): void {
  const prefix = root.endsWith(separator) ? root : root + separator;
  if (file !== root && file.indexOf(prefix) !== 0) {
    throw new Error("Invalid storage path.");
  }
  if (file.indexOf("\0") !== -1) {
    throw new Error("Invalid storage path.");
  }
}

export function isMissingFile(error: unknown): boolean {
  return errorCode(error) === "ENOENT";
}
