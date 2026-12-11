export const STORAGE_TYPES = [
  "localStorage",
  "sessionStorage",
  "cookies",
  "indexedDB",
  "cache",
  "opfs",
  "memory",
  "file",
] as const;

export type StorageType = (typeof STORAGE_TYPES)[number];

export type StorageEnvironment = "browser" | "server";

export type WriteAction =
  | "set"
  | "update"
  | "remove"
  | "setMany"
  | "removeMany"
  | "clear";

export interface CookieOptions {
  expires?: Date | string | number;
  path?: string;
  domain?: string;
  maxAge?: number;
  sameSite?: "Strict" | "Lax" | "None";
  secure?: boolean;
  httpOnly?: boolean;
}

export interface SetOptions extends CookieOptions {
  /** Lifetime in milliseconds. Expired values read as missing and are deleted. */
  ttl?: number;
  /** Skip the onWrite hook. Useful while hydrating remote data. */
  silent?: boolean;
}

export interface WriteHookEvent {
  name: string;
  type: string;
  environment: StorageEnvironment;
  action: WriteAction;
  key: string | null;
  value: unknown;
  entries?: Array<{ key: string; value: unknown }>;
  timestamp: number;
}

export interface InitHookContext {
  name: string;
  type: string;
  environment: StorageEnvironment;
  get(key: string, id?: unknown): any;
  set(key: string, value: unknown, options?: SetOptions): any;
  update(key: string, value: unknown, options?: SetOptions): any;
  remove(key: string, id?: unknown): any;
  getMany(keysOrStore: string[] | string, ids?: unknown[]): any;
  setMany(entriesOrStore: BulkEntries | string, recordsOrOptions?: unknown, options?: SetOptions): any;
  removeMany(keysOrStore: string[] | string, ids?: unknown[]): any;
}

export type BulkEntry = [string, unknown] | { key: string; value: unknown };

export type BulkEntries = Record<string, unknown> | BulkEntry[];

export interface LionXStorageOptions {
  /** Storage backend. Defaults to localStorage. */
  type?: StorageType | string;
  /** Instance name. Defaults to "lionxstorage". */
  name?: string;
  /** Print each read and write with console.table. Keep this off in production. */
  debug?: boolean;
  /**
   * AES-GCM secret. When set, stored values are encrypted and methods return promises.
   * The secret is bound to the instance name.
   */
  secret?: string;
  /**
   * Prefix keys with the instance name so instances cannot read each other.
   * Defaults to true. Set false only to share the raw key space.
   */
  namespace?: boolean;
  /** indexedDB database name. Defaults to the instance name. */
  databaseName?: string | null;
  /** indexedDB version. Defaults to 1. */
  version?: number | null;
  /** Node directory for type "file". Defaults to .lionxstorage in the working directory. */
  directory?: string;
  /** Incoming Cookie header when running on the server. */
  cookieHeader?: string;
  /** Called once while the instance is created. Writes from this hook do not emit onWrite. */
  onInit?: (context: InitHookContext) => void | Promise<void>;
  /** Called after a local write so the app can send the key and value to its own remote. */
  onWrite?: (event: WriteHookEvent) => void | Promise<void>;
}

export interface StorageDriver {
  readonly async: boolean;
  get(key: string): string | null | Promise<string | null>;
  set(key: string, raw: string, options?: SetOptions): void | Promise<void>;
  remove(key: string): void | Promise<void>;
  keys(): string[] | Promise<string[]>;
  destroy(): void;
}

export interface CookieDriver extends StorageDriver {
  getCookieHeader(): string;
  getSetCookieHeaders(): string[];
}
