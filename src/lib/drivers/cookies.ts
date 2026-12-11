import { CookieDriver, SetOptions } from "../types";
import { isSafeKey } from "../helpers/security";

const SAME_SITE = new Set(["Strict", "Lax", "None"]);

function attribute(value: string, label: string): string {
  if (/[\r\n;]/.test(value)) {
    throw new Error(`Invalid cookie ${label}.`);
  }
  return value;
}

function sameSiteValue(value: string | undefined): "Strict" | "Lax" | "None" {
  if (!value) return "Lax";
  const match = ["Strict", "Lax", "None"].find(
    (item) => item.toLowerCase() === value.toLowerCase()
  );
  if (!match || !SAME_SITE.has(match)) {
    throw new Error("Invalid SameSite value.");
  }
  return match as "Strict" | "Lax" | "None";
}

function expiryDate(value: SetOptions["expires"]): Date | undefined {
  if (value === undefined) return undefined;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error("expires must be a valid Date.");
  return date;
}

export function serializeCookie(
  key: string,
  raw: string,
  options: SetOptions = {},
  includeHttpOnly = false
): string {
  const name = encodeURIComponent(key);
  const value = encodeURIComponent(raw);
  const path = attribute(options.path || "/", "path");
  const sameSite = sameSiteValue(options.sameSite);
  let secure = options.secure;
  const page = globalThis as { location?: { protocol?: string } };
  if (secure === undefined && page.location && page.location.protocol === "https:") {
    secure = true;
  }
  if (sameSite === "None" && !secure) {
    throw new Error("SameSite=None requires the Secure attribute.");
  }

  const parts = [`${name}=${value}`, `Path=${path}`, `SameSite=${sameSite}`];
  const expires = expiryDate(options.expires);
  if (expires) parts.push(`Expires=${expires.toUTCString()}`);
  if (typeof options.maxAge === "number" && Number.isFinite(options.maxAge)) {
    parts.push(`Max-Age=${Math.floor(options.maxAge)}`);
  }
  if (options.domain) parts.push(`Domain=${attribute(options.domain, "domain")}`);
  if (secure) parts.push("Secure");
  if (includeHttpOnly && options.httpOnly) parts.push("HttpOnly");

  const line = parts.join("; ");
  if (/[\r\n]/.test(line)) throw new Error("Invalid cookie.");
  if (line.length > 4096) {
    throw new Error("Cookie exceeds the 4096 byte browser limit.");
  }
  return line;
}

function parseCookieHeader(header: string): Map<string, string> {
  const jar = new Map<string, string>();
  if (!header) return jar;
  const parts = header.split(";");
  for (let index = 0; index < parts.length; index += 1) {
    const trimmed = parts[index].trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    let key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    try {
      key = decodeURIComponent(key);
      value = decodeURIComponent(value);
    } catch (_error) {
      continue;
    }
    if (!isSafeKey(key)) continue;
    jar.set(key, value);
  }
  return jar;
}

function decodeCookieComponent(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch (_error) {
    return value;
  }
}

function readDocumentCookie(key: string): string | null {
  if (typeof document === "undefined" || !document.cookie) return null;
  const parts = document.cookie.split("; ");
  for (let index = 0; index < parts.length; index += 1) {
    const eq = parts[index].indexOf("=");
    if (eq <= 0) continue;
    const name = decodeCookieComponent(parts[index].slice(0, eq));
    if (name !== key) continue;
    return decodeCookieComponent(parts[index].slice(eq + 1));
  }
  return null;
}

function documentKeys(): string[] {
  if (typeof document === "undefined" || !document.cookie) return [];
  const keys: string[] = [];
  const parts = document.cookie.split("; ");
  for (let index = 0; index < parts.length; index += 1) {
    const eq = parts[index].indexOf("=");
    if (eq <= 0) continue;
    try {
      const key = decodeURIComponent(parts[index].slice(0, eq));
      if (isSafeKey(key)) keys.push(key);
    } catch (_error) {
      continue;
    }
  }
  return keys;
}

export function createCookieDriver(cookieHeader?: string): CookieDriver {
  const browser =
    typeof document !== "undefined" && typeof document.cookie === "string";
  const jar = browser ? new Map<string, string>() : parseCookieHeader(cookieHeader || "");
  const setCookies = new Map<string, string>();
  const remembered = new Map<string, SetOptions>();

  const driver: CookieDriver = {
    async: false,
    get(key) {
      const value = browser
        ? readDocumentCookie(key)
        : jar.has(key)
          ? (jar.get(key) as string)
          : null;
      if (value === null || value === "") return null;
      return value;
    },
    set(key, raw, options) {
      const safeOptions = options || {};
      const line = serializeCookie(key, raw, safeOptions, !browser);
      if (browser) {
        document.cookie = serializeCookie(key, raw, safeOptions, false);
      } else {
        jar.set(key, raw);
      }
      setCookies.set(key, line);
      remembered.set(key, safeOptions);
    },
    remove(key) {
      const previous = remembered.get(key) || {};
      const options: SetOptions = {
        path: previous.path || "/",
        domain: previous.domain,
        sameSite: previous.sameSite,
        secure: previous.secure,
        expires: new Date(0),
      };
      driver.set(key, "", options);
      if (!browser) jar.delete(key);
      remembered.delete(key);
    },
    keys() {
      return browser ? documentKeys() : Array.from(jar.keys());
    },
    destroy() {
      jar.clear();
      setCookies.clear();
      remembered.clear();
    },
    getCookieHeader() {
      const keys = driver.keys() as string[];
      return keys
        .map((key) => {
          const raw = driver.get(key);
          const value = typeof raw === "string" ? raw : "";
          return `${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
        })
        .join("; ");
    },
    getSetCookieHeaders() {
      return Array.from(setCookies.values());
    },
  };

  return driver;
}
