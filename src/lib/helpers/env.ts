import { StorageType, STORAGE_TYPES, StorageEnvironment } from "../types";
import { errorMessage } from "./async";

const TYPE_ALIASES: Record<string, StorageType> = {
  localstorage: "localStorage",
  local: "localStorage",
  sessionstorage: "sessionStorage",
  session: "sessionStorage",
  cookie: "cookies",
  cookies: "cookies",
  indexeddb: "indexedDB",
  idb: "indexedDB",
  cache: "cache",
  cachestorage: "cache",
  opfs: "opfs",
  filesystem: "opfs",
  file: "file",
  fs: "file",
  memory: "memory",
  ram: "memory",
};

export function getEnvironment(): StorageEnvironment {
  if (typeof document !== "undefined") return "browser";
  if (typeof window !== "undefined" && typeof window.localStorage !== "undefined") {
    return "browser";
  }
  return "server";
}

export function normalizeStorageType(input: string): StorageType {
  const alias = TYPE_ALIASES[String(input).trim().toLowerCase()];
  if (!alias) {
    throw new Error(`Store type '${input}' is not supported.`);
  }
  return alias;
}

export function canUseNodeFs(): boolean {
  return typeof process !== "undefined" && !!process.versions && !!process.versions.node;
}

function canUseWebStorage(kind: "localStorage" | "sessionStorage"): boolean {
  try {
    if (typeof window === "undefined") return false;
    const storage = window[kind];
    return !!storage && typeof storage.getItem === "function";
  } catch (error) {
    void error;
    return false;
  }
}

export function isStoreTypeSupported(storeType: StorageType): boolean {
  switch (storeType) {
    case "localStorage":
      return canUseWebStorage("localStorage");
    case "sessionStorage":
      return canUseWebStorage("sessionStorage");
    case "cookies":
      if (typeof document !== "undefined" && typeof document.cookie === "string") {
        return true;
      }
      return getEnvironment() === "server";
    case "indexedDB":
      return getIndexedDbFactory() !== null;
    case "cache":
      return typeof caches !== "undefined" && typeof caches.open === "function";
    case "opfs":
      return (
        typeof navigator !== "undefined" &&
        !!navigator.storage &&
        typeof navigator.storage.getDirectory === "function"
      );
    case "memory":
      return true;
    case "file":
      return canUseNodeFs() && typeof document === "undefined";
    default:
      return false;
  }
}

export function supportedStorageTypes(): StorageType[] {
  return STORAGE_TYPES.filter((storeType) => isStoreTypeSupported(storeType));
}

export function assertStoreAvailable(storeType: StorageType): void {
  if (isStoreTypeSupported(storeType)) return;
  const hint = availabilityHint(storeType);
  throw new Error(
    `Store type '${storeType}' is not available in this ${getEnvironment()} environment. ${hint}`
  );
}

function availabilityHint(storeType: StorageType): string {
  switch (storeType) {
    case "file":
      return 'Use type "opfs" in the browser or run file storage on Node.js.';
    case "opfs":
      return 'Origin private file system is browser-only. Use type "file" on Node.js.';
    case "memory":
      return "Memory storage should always be available.";
    case "cookies":
      return "Cookies work through document.cookie or a server cookie jar.";
    default:
      return "This storage belongs to the browser.";
  }
}

export function getIndexedDbFactory(): IDBFactory | null {
  const scope = (typeof window !== "undefined" ? window : globalThis) as {
    indexedDB?: IDBFactory;
    mozIndexedDB?: IDBFactory;
    webkitIndexedDB?: IDBFactory;
    msIndexedDB?: IDBFactory;
  };
  return scope.indexedDB || scope.mozIndexedDB || scope.webkitIndexedDB || scope.msIndexedDB || null;
}

export function loadNodeModule(name: string): any {
  if (!canUseNodeFs()) {
    throw new Error(`${name} is only available in Node.js.`);
  }
  const getBuiltin = (
    process as unknown as { getBuiltinModule?: (id: string) => any }
  ).getBuiltinModule;
  if (typeof getBuiltin === "function") {
    const builtin = getBuiltin(name);
    if (builtin) return builtin;
  }
  const mod = typeof module !== "undefined" ? module : undefined;
  const globalReq = (globalThis as unknown as { require?: (id: string) => any }).require;
  const req =
    (mod && typeof mod.require === "function" && mod.require.bind(mod)) ||
    (typeof globalReq === "function" ? globalReq : null);
  if (typeof req !== "function") {
    throw new Error(`${name} is only available in Node.js.`);
  }
  try {
    return req(name);
  } catch (error) {
    throw new Error(`Unable to load Node.js module '${name}': ${errorMessage(error)}`);
  }
}
