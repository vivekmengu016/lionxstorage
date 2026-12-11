import { IndexedDbStore } from "./drivers/indexeddb";
import { asCookieDriver, createDriver } from "./drivers/create";
import { isPromise, noop } from "./helpers/async";
import { assertBulkCount, normalizeEntries } from "./helpers/bulk";
import { EXPIRED, ValueCodec } from "./helpers/codec";
import { debugTable, previewValue } from "./helpers/debug";
import {
  assertStoreAvailable,
  getEnvironment,
  normalizeStorageType,
  supportedStorageTypes,
} from "./helpers/env";
import {
  DEFAULT_NAME,
  assertInstanceName,
  assertKey,
  assertSerializable,
  isSafeKey,
  snapshot,
} from "./helpers/security";
import {
  BulkEntries,
  CookieDriver,
  InitHookContext,
  LionXStorageOptions,
  SetOptions,
  StorageDriver,
  StorageEnvironment,
  StorageType,
  WriteAction,
  WriteHookEvent,
} from "./types";

export {
  STORAGE_TYPES,
} from "./types";
export type {
  BulkEntries,
  CookieOptions,
  InitHookContext,
  LionXStorageOptions,
  SetOptions,
  StorageEnvironment,
  StorageType,
  WriteAction,
  WriteHookEvent,
} from "./types";

const DESTROYED = "This lionxstorage instance has been destroyed.";

class LionXStorage {
  readonly name: string;
  readonly type: string;
  readonly environment: StorageEnvironment;
  ready: Promise<void> = Promise.resolve();

  private readonly storeType: StorageType;
  private readonly namespace: boolean;
  private readonly migrateLegacy: boolean;
  private readonly debug: boolean;
  private readonly codec: ValueCodec;
  private driver: StorageDriver | null;
  private cookies: CookieDriver | null;
  private idb: IndexedDbStore | null;
  private onInit?: LionXStorageOptions["onInit"];
  private onWrite?: LionXStorageOptions["onWrite"];
  private initContext: InitHookContext;
  private disposed = false;
  private emitting = false;
  private initDepth = 0;

  constructor(
    storeTypeOrOptions?: string | LionXStorageOptions,
    databaseName?: string | null,
    version?: number | null
  ) {
    const fromOptions = !!storeTypeOrOptions && typeof storeTypeOrOptions === "object";
    const options: LionXStorageOptions = fromOptions ? storeTypeOrOptions : {};
    const requestedType = fromOptions
      ? options.type || "localStorage"
      : storeTypeOrOptions || "localStorage";

    this.storeType = normalizeStorageType(String(requestedType));
    assertStoreAvailable(this.storeType);
    this.name = assertInstanceName(
      options.name === undefined ? DEFAULT_NAME : options.name
    );
    this.type = this.storeType;
    this.namespace = options.namespace !== false;
    this.environment = getEnvironment();
    this.debug = options.debug === true;
    this.migrateLegacy =
      !fromOptions &&
      this.namespace &&
      this.name === DEFAULT_NAME &&
      this.sharedStorage();
    this.onInit = options.onInit;
    this.onWrite = options.onWrite;
    this.codec = new ValueCodec(options.secret, this.name);

    if (this.storeType === "indexedDB") {
      const dbName = fromOptions ? options.databaseName || this.name : databaseName || this.name;
      const dbVersion = fromOptions ? options.version ?? 1 : version ?? 1;
      this.idb = new IndexedDbStore(String(dbName), positiveVersion(dbVersion));
      this.driver = null;
      this.cookies = null;
    } else {
      this.idb = null;
      this.driver = createDriver(this.storeType, options, this.name);
      this.cookies = asCookieDriver(this.driver);
    }

    this.initContext = this.createContext();
    this.start();
  }

  static supported(): StorageType[] {
    return supportedStorageTypes();
  }

  static environment(): StorageEnvironment {
    return getEnvironment();
  }

  init(
    objectStoreNames: string[] = [],
    keyPath = "id",
    deleteObjectStore: string[] = []
  ): Promise<void> {
    this.assertAlive();
    if (!this.idb) throw new Error("init() is only available for indexedDB.");
    if (!Array.isArray(objectStoreNames) || !Array.isArray(deleteObjectStore)) {
      throw new Error("Object store names must be arrays.");
    }
    objectStoreNames.forEach((storeName) => assertKey(storeName));
    deleteObjectStore.forEach((storeName) => assertKey(storeName));
    if (typeof keyPath !== "string" || !/^[A-Za-z0-9_.$]+$/.test(keyPath)) {
      throw new Error("Invalid indexedDB key path.");
    }
    return this.idb.init(objectStoreNames, keyPath, deleteObjectStore);
  }

  set(key: string, value: any, options?: SetOptions): any {
    this.assertAlive();
    if (this.idb) return this.setIndexed(key, value, options, "set");
    return this.publish(this.write(key, value, options, "set", true));
  }

  get(key: string, id?: any): any {
    this.assertAlive();
    if (this.idb) {
      return id === undefined ? this.getAllIndexed(key, true) : this.getOneIndexed(key, id, true);
    }
    assertKey(key);
    const result = this.read(key);
    const done = (value: unknown) => {
      this.debugRows("get", [{ key, value }]);
      return value;
    };
    return this.publish(isPromise(result) ? result.then(done) : done(result));
  }

  update(key: string, value: any, options?: SetOptions): any {
    this.assertAlive();
    if (this.idb) return this.updateIndexed(key, value, options);
    assertKey(key);
    const current = this.read(key);
    const done = (existing: unknown) => {
      if (existing === null) return undefined;
      return this.write(key, value, options, "update", true);
    };
    return this.publish(isPromise(current) ? current.then(done) : done(current));
  }

  remove(key: string, id?: any): any {
    this.assertAlive();
    if (this.idb) return this.removeIndexed(key, id);
    const result = this.deleteKey(key, true);
    const done = () => undefined;
    return this.publish(isPromise(result) ? result.then(done) : done());
  }

  setMany(entries: BulkEntries | string, records?: any, options?: SetOptions): any {
    this.assertAlive();
    if (this.idb) {
      if (typeof entries !== "string" || !Array.isArray(records)) {
        throw new Error("indexedDB setMany expects (objectStoreName, records).");
      }
      return this.setManyIndexed(entries, records, options);
    }
    const bulkOptions = (records && !Array.isArray(records) ? records : options) as
      | SetOptions
      | undefined;
    return this.publish(this.setManyKv(entries as BulkEntries, bulkOptions));
  }

  getMany(keys: string[] | string, ids?: any[]): any {
    this.assertAlive();
    if (this.idb) {
      if (typeof keys !== "string" || !Array.isArray(ids)) {
        throw new Error("indexedDB getMany expects (objectStoreName, ids).");
      }
      return this.getManyIndexed(keys, ids);
    }
    if (!Array.isArray(keys)) throw new Error("getMany expects an array of keys.");
    return this.publish(this.readMany(keys, "getMany"));
  }

  removeMany(keys: string[] | string, ids?: any[]): any {
    this.assertAlive();
    if (this.idb) {
      if (typeof keys !== "string" || !Array.isArray(ids)) {
        throw new Error("indexedDB removeMany expects (objectStoreName, ids).");
      }
      return this.removeManyIndexed(keys, ids);
    }
    if (!Array.isArray(keys)) throw new Error("removeMany expects an array of keys.");
    return this.publish(this.removeManyKv(keys));
  }

  keys(): any {
    this.assertAlive();
    if (this.idb) {
      throw new Error("keys() is not available for indexedDB. Use get(storeName) to read a store.");
    }
    const listed = this.kv().keys();
    const done = (stored: string[]) => {
      const result = this.ownedKeys(stored);
      this.debugRows("keys", [{ key: "*", value: result }]);
      return result;
    };
    return this.publish(isPromise(listed) ? listed.then(done) : done(listed));
  }

  getAll(storeName?: string): any {
    this.assertAlive();
    if (this.idb) {
      if (!storeName) throw new Error("indexedDB getAll expects an object store name.");
      return this.getAllIndexed(storeName, true);
    }
    const listed = this.kv().keys();
    const done = (stored: string[]) => this.readMany(this.ownedKeys(stored), "getAll");
    return this.publish(isPromise(listed) ? listed.then(done) : done(listed));
  }

  has(key: string, id?: any): any {
    this.assertAlive();
    if (this.idb) {
      if (id === undefined) throw new Error("indexedDB has() requires a record id.");
      return this.getOneIndexed(key, id, false).then((value) => {
        const exists = value !== null && value !== undefined;
        this.debugRows("has", [{ key, value: exists }]);
        return exists;
      });
    }
    assertKey(key);
    const result = this.read(key);
    const done = (value: unknown) => {
      const exists = value !== null;
      this.debugRows("has", [{ key, value: exists }]);
      return exists;
    };
    return this.publish(isPromise(result) ? result.then(done) : done(result));
  }

  clear(storeName?: string): any {
    this.assertAlive();
    if (this.idb) {
      if (!storeName) throw new Error("indexedDB clear expects an object store name.");
      return this.clearIndexed(storeName);
    }
    return this.publish(this.clearKv());
  }

  getCookieHeader(): string {
    this.assertAlive();
    if (!this.cookies) {
      throw new Error("getCookieHeader() is only available for cookies.");
    }
    return this.cookies.getCookieHeader();
  }

  getSetCookieHeaders(): string[] {
    this.assertAlive();
    if (!this.cookies) {
      throw new Error("getSetCookieHeaders() is only available for cookies.");
    }
    return this.cookies.getSetCookieHeaders();
  }

  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.onInit = undefined;
    this.onWrite = undefined;
    this.codec.destroy();
    if (this.driver) this.driver.destroy();
    if (this.idb) this.idb.destroy();
    this.driver = null;
    this.cookies = null;
    this.idb = null;
  }

  private start(): void {
    try {
      if (this.codec.async) {
        this.ready = this.codec
          .prepare()
          .then(() => this.runInit())
          .then(() => undefined);
      } else {
        const result = this.runInit();
        this.ready = Promise.resolve(result).then(() => undefined);
      }
    } catch (error) {
      this.ready = Promise.reject(error);
      this.ready.catch(noop);
      throw error;
    }
    this.ready.catch((error) => {
      if (this.debug) console.error("[lionxstorage] onInit failed", error);
    });
  }

  private runInit(): void | Promise<void> {
    if (!this.onInit || this.disposed) return undefined;
    this.initDepth += 1;
    try {
      const result = this.onInit(this.initContext);
      if (isPromise(result)) {
        return result.then(
          () => {
            this.initDepth -= 1;
          },
          (error) => {
            this.initDepth -= 1;
            throw error;
          }
        );
      }
      this.initDepth -= 1;
      return undefined;
    } catch (error) {
      this.initDepth -= 1;
      throw error;
    }
  }

  private createContext(): InitHookContext {
    const quiet = (options?: SetOptions): SetOptions => ({ ...(options || {}), silent: true });
    return {
      name: this.name,
      type: this.storeType,
      environment: this.environment,
      get: (key, id) => this.get(key, id as any),
      set: (key, value, options) => this.set(key, value, quiet(options)),
      update: (key, value, options) => this.update(key, value, quiet(options)),
      remove: (key, id) => this.remove(key, id),
      getMany: (keysOrStore, ids) => this.getMany(keysOrStore as any, ids as any),
      setMany: (entriesOrStore, recordsOrOptions, options) => {
        if (this.idb) return this.setMany(entriesOrStore, recordsOrOptions, quiet(options));
        const bulkOptions =
          recordsOrOptions && typeof recordsOrOptions === "object" && !Array.isArray(recordsOrOptions)
            ? (recordsOrOptions as SetOptions)
            : options;
        return this.setMany(entriesOrStore, quiet(bulkOptions));
      },
      removeMany: (keysOrStore, ids) => this.removeMany(keysOrStore as any, ids as any),
    };
  }

  private sharedStorage(): boolean {
    return (
      this.storeType === "localStorage" ||
      this.storeType === "sessionStorage" ||
      this.storeType === "cookies"
    );
  }

  private assertAlive(): void {
    if (this.disposed) throw new Error(DESTROYED);
  }

  private kv(): StorageDriver {
    if (!this.driver) throw new Error(`Store type '${this.storeType}' cannot serve this call.`);
    return this.driver;
  }

  private needsAsync(): boolean {
    return this.codec.async || !!this.driver?.async || this.storeType === "indexedDB";
  }

  private publish(result: any): any {
    if (isPromise(result) || this.needsAsync()) return Promise.resolve(result);
    return result;
  }

  private toStoredKey(key: string): string {
    return this.namespace ? `${this.name}::${key}` : key;
  }

  private fromStoredKey(stored: string): string | null {
    if (!this.namespace) return isSafeKey(stored) ? stored : null;
    const prefix = `${this.name}::`;
    if (stored.indexOf(prefix) !== 0) return null;
    const key = stored.slice(prefix.length);
    return isSafeKey(key) ? key : null;
  }

  private ownedKeys(stored: string[]): string[] {
    const keys: string[] = [];
    for (let index = 0; index < stored.length; index += 1) {
      const key = this.fromStoredKey(stored[index]);
      if (key !== null) keys.push(key);
    }
    return keys;
  }

  private cookieOptions(options?: SetOptions): SetOptions | undefined {
    if (this.storeType !== "cookies" || !options || options.expires || options.ttl === undefined) {
      return options;
    }
    return { ...options, expires: new Date(Date.now() + options.ttl) };
  }

  private read(key: string): any {
    const storedKey = this.toStoredKey(key);
    return this.afterRaw(this.kv().get(storedKey), (existing) => {
      if (existing !== null) return this.decodeStored(storedKey, existing);
      if (!this.migrateLegacy || storedKey === key) return null;
      return this.afterRaw(this.kv().get(key), (legacy) => {
        if (legacy === null) return null;
        const moved = this.kv().set(storedKey, legacy);
        const finishMove = () => {
          const removed = this.kv().remove(key);
          if (isPromise(removed)) removed.then(noop, noop);
          return this.decodeStored(storedKey, legacy);
        };
        return isPromise(moved) ? moved.then(finishMove) : finishMove();
      });
    });
  }

  private decodeStored(storedKey: string, raw: string): any {
    const decoded = this.codec.decode(raw);
    const done = (value: unknown) => {
      if (value !== EXPIRED) return value;
      const removed = this.kv().remove(storedKey);
      if (isPromise(removed)) removed.then(noop, noop);
      return null;
    };
    return isPromise(decoded) ? decoded.then(done) : done(decoded);
  }

  private write(
    key: string,
    value: any,
    options: SetOptions | undefined,
    action: "set" | "update",
    emit: boolean
  ): any {
    assertKey(key);
    const storedKey = this.toStoredKey(key);
    const encoded = this.codec.encode(value, options);
    const persist = (raw: string) => {
      const result = this.kv().set(storedKey, raw, this.cookieOptions(options));
      const after = () => {
        this.dropLegacy(key, storedKey);
        if (!emit) return undefined;
        this.debugRows(action, [{ key, value }]);
        if (!options?.silent) this.emitWrite({ action, key, value });
        return undefined;
      };
      return isPromise(result) ? result.then(after) : after();
    };
    return isPromise(encoded) ? encoded.then(persist) : persist(encoded);
  }

  private dropLegacy(key: string, storedKey: string): void {
    if (!this.migrateLegacy || storedKey === key) return;
    const legacy = this.kv().get(key);
    const removeIfPresent = (existing: string | null) => {
      if (existing === null) return;
      const removed = this.kv().remove(key);
      if (isPromise(removed)) removed.then(noop, noop);
    };
    if (isPromise(legacy)) legacy.then(removeIfPresent, noop);
    else removeIfPresent(legacy);
  }

  private deleteKey(key: string, emit: boolean): any {
    assertKey(key);
    const storedKey = this.toStoredKey(key);
    return this.afterRaw(this.kv().get(storedKey), (existing) => {
      if (existing === null && this.migrateLegacy && storedKey !== key) {
        return this.afterRaw(this.kv().get(key), (legacy) => {
          if (legacy === null) return { found: false, value: null };
        return this.removeStored(key, key, legacy, emit);
      });
    }
    if (existing === null) return { found: false, value: null };
    return this.removeStored(storedKey, key, existing, emit);
  });
}

  private removeStored(storedKey: string, userKey: string, raw: string, emit: boolean): any {
    const decoded = this.codec.decode(raw);
    const done = (value: unknown) => {
      const removed = this.kv().remove(storedKey);
      const after = () => {
        const plain = value === EXPIRED ? null : value;
        if (emit) {
          this.debugRows("remove", [{ key: userKey, value: plain }]);
          this.emitWrite({ action: "remove", key: userKey, value: plain });
        }
        return { found: true, value: plain };
      };
      return isPromise(removed) ? removed.then(after) : after();
    };
    return isPromise(decoded) ? decoded.then(done) : done(decoded);
  }

  private setManyKv(entries: BulkEntries, options?: SetOptions): any {
    const list = normalizeEntries(entries);
    list.forEach((entry) => assertKey(entry.key));
    if (list.length === 0) return undefined;
    const writeAll = () => {
      for (let index = 0; index < list.length; index += 1) {
        const written = this.write(list[index].key, list[index].value, options, "set", false);
        if (isPromise(written)) {
          return written.then(() => writeRest(index + 1));
        }
      }
      return undefined;
    };
    const writeRest = (start: number): any => {
      for (let index = start; index < list.length; index += 1) {
        const written = this.write(list[index].key, list[index].value, options, "set", false);
        if (isPromise(written)) return written.then(() => writeRest(index + 1));
      }
      return undefined;
    };
    const finish = () => {
      this.debugRows(
        "setMany",
        list.map((entry) => ({ key: entry.key, value: entry.value }))
      );
      if (!options?.silent) {
        this.emitWrite({ action: "setMany", key: null, value: null, entries: list });
      }
    };
    if (this.needsAsync()) {
      return Promise.resolve()
        .then(writeAll)
        .then(finish);
    }
    writeAll();
    finish();
    return undefined;
  }

  private readMany(keys: string[], action: "getMany" | "getAll"): any {
    assertBulkCount(keys.length);
    keys.forEach((key) => assertKey(key));
    const fill = (): any => {
      const out: Record<string, unknown> = {};
      const next = (index: number): any => {
        if (index >= keys.length) {
          this.debugRows(
            action,
            keys.map((key) => ({ key, value: out[key] }))
          );
          return out;
        }
        const value = this.read(keys[index]);
        if (isPromise(value)) {
          return value.then((resolved) => {
            out[keys[index]] = resolved;
            return next(index + 1);
          });
        }
        out[keys[index]] = value;
        return next(index + 1);
      };
      return next(0);
    };
    return fill();
  }

  private removeManyKv(keys: string[]): any {
    assertBulkCount(keys.length);
    keys.forEach((key) => assertKey(key));
    const entries: Array<{ key: string; value: unknown }> = [];
    const next = (index: number): any => {
      if (index >= keys.length) {
        this.debugRows(
          "removeMany",
          entries.map((entry) => ({ key: entry.key, value: entry.value }))
        );
        if (entries.length > 0) {
          this.emitWrite({ action: "removeMany", key: null, value: null, entries });
        }
        return undefined;
      }
      const removed = this.deleteKey(keys[index], false);
      const collect = (outcome: { found: boolean; value: unknown }) => {
        if (outcome.found) entries.push({ key: keys[index], value: outcome.value });
        return next(index + 1);
      };
      return isPromise(removed) ? removed.then(collect) : collect(removed);
    };
    return next(0);
  }

  private clearKv(): any {
    const listed = this.kv().keys();
    const done = (stored: string[]) => {
      const keys = this.ownedKeys(stored);
      const next = (index: number): any => {
        if (index >= keys.length) {
          this.debugRows(
            "clear",
            keys.map((key) => ({ key, value: null }))
          );
          this.emitWrite({
            action: "clear",
            key: null,
            value: null,
            entries: keys.map((key) => ({ key, value: null })),
          });
          return undefined;
        }
        const removed = this.kv().remove(this.toStoredKey(keys[index]));
        return isPromise(removed) ? removed.then(() => next(index + 1)) : next(index + 1);
      };
      return next(0);
    };
    return isPromise(listed) ? listed.then(done) : done(listed);
  }

  private async getAllIndexed(storeName: string, log: boolean): Promise<any[]> {
    assertKey(storeName);
    const rows = await this.requireIdb().getAll(storeName);
    const values: any[] = [];
    for (let index = 0; index < rows.length; index += 1) {
      const value = await this.decodeIndexed(rows[index]);
      if (value === EXPIRED) {
        if (rows[index] && rows[index].id !== undefined) {
          await this.requireIdb().delete(storeName, rows[index].id);
        }
        continue;
      }
      values.push(value);
    }
    if (log) this.debugRows("get", [{ key: storeName, value: values }]);
    return values;
  }

  private async getOneIndexed(storeName: string, id: IDBValidKey, log: boolean): Promise<any> {
    assertKey(storeName);
    const row = await this.requireIdb().getOne(storeName, id);
    if (row === null || typeof row === "undefined") {
      if (log) this.debugRows("get", [{ key: storeName, value: null }]);
      return null;
    }
    const value = await this.decodeIndexed(row);
    if (value === EXPIRED) {
      await this.requireIdb().delete(storeName, id);
      if (log) this.debugRows("get", [{ key: storeName, value: null }]);
      return null;
    }
    if (log) this.debugRows("get", [{ key: storeName, value }]);
    return value;
  }

  private async getManyIndexed(storeName: string, ids: any[]): Promise<any[]> {
    assertKey(storeName);
    assertBulkCount(ids.length);
    const rows = await this.requireIdb().getMany(storeName, ids);
    const values: any[] = [];
    for (let index = 0; index < rows.length; index += 1) {
      if (rows[index] === null || typeof rows[index] === "undefined") {
        values.push(null);
        continue;
      }
      const value = await this.decodeIndexed(rows[index]);
      if (value === EXPIRED) {
        await this.requireIdb().delete(storeName, ids[index]);
        values.push(null);
        continue;
      }
      values.push(value);
    }
    this.debugRows(
      "getMany",
      values.map((value, index) => ({ key: String(ids[index]), value }))
    );
    return values;
  }

  private async setIndexed(
    storeName: string,
    value: any,
    options: SetOptions | undefined,
    action: "set" | "update"
  ): Promise<void> {
    assertKey(storeName);
    assertSerializable(value);
    const record = await this.encodeIndexed(value, options);
    await this.requireIdb().put(storeName, record);
    this.debugRows(action, [{ key: storeName, value }]);
    if (!options?.silent) this.emitWrite({ action, key: storeName, value });
  }

  private async setManyIndexed(storeName: string, records: any[], options?: SetOptions): Promise<void> {
    assertKey(storeName);
    assertBulkCount(records.length);
    const stored = [];
    for (let index = 0; index < records.length; index += 1) {
      assertSerializable(records[index]);
      stored.push(await this.encodeIndexed(records[index], options));
    }
    await this.requireIdb().putMany(storeName, stored);
    this.debugRows(
      "setMany",
      records.map((record) => ({ key: storeName, value: record }))
    );
    if (!options?.silent) {
      this.emitWrite({
        action: "setMany",
        key: storeName,
        value: null,
        entries: records.map((record) => ({
          key: record && typeof record === "object" && record.id !== undefined ? String(record.id) : storeName,
          value: record,
        })),
      });
    }
  }

  private async updateIndexed(storeName: string, value: any, options?: SetOptions): Promise<any> {
    assertKey(storeName);
    if (!value || typeof value !== "object" || Array.isArray(value) || value.id === undefined) {
      throw new Error("indexedDB update requires an object with an id.");
    }
    const existing = await this.getOneIndexed(storeName, value.id, false);
    const next = { ...(existing || {}), ...value };
    await this.setIndexed(storeName, next, options, "update");
    return next;
  }

  private async removeIndexed(storeName: string, id: any): Promise<void> {
    assertKey(storeName);
    if (id === undefined) throw new Error("indexedDB remove requires the record id.");
    const existing = await this.getOneIndexed(storeName, id, false);
    await this.requireIdb().delete(storeName, id);
    this.debugRows("remove", [{ key: storeName, value: existing }]);
    this.emitWrite({ action: "remove", key: storeName, value: existing });
  }

  private async removeManyIndexed(storeName: string, ids: any[]): Promise<void> {
    assertKey(storeName);
    assertBulkCount(ids.length);
    const entries = [];
    for (let index = 0; index < ids.length; index += 1) {
      const existing = await this.getOneIndexed(storeName, ids[index], false);
      entries.push({ key: String(ids[index]), value: existing });
    }
    await this.requireIdb().deleteMany(storeName, ids);
    this.debugRows("removeMany", entries);
    this.emitWrite({ action: "removeMany", key: storeName, value: null, entries });
  }

  private async clearIndexed(storeName: string): Promise<void> {
    assertKey(storeName);
    const rows = await this.getAllIndexed(storeName, false);
    await this.requireIdb().clear(storeName);
    const entries = rows.map((row) => ({
      key: row && typeof row === "object" && row.id !== undefined ? String(row.id) : storeName,
      value: row,
    }));
    this.debugRows("clear", entries);
    this.emitWrite({ action: "clear", key: storeName, value: null, entries });
  }

  private async encodeIndexed(value: any, options?: SetOptions): Promise<any> {
    const timed = !!options && (options.ttl !== undefined || options.expires !== undefined);
    if (!this.codec.async && !timed) return value;
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
      throw new Error("indexedDB values must be objects when encryption or expiry is enabled.");
    }
    const payload = await Promise.resolve(this.codec.encode(value, options));
    const record: Record<string, unknown> = { __lx: payload };
    if ("id" in value) record.id = value.id;
    return record;
  }

  private async decodeIndexed(stored: any): Promise<any> {
    if (!stored || typeof stored !== "object" || !("__lx" in stored)) return stored;
    return this.codec.decode((stored as { __lx: string }).__lx);
  }

  private requireIdb(): IndexedDbStore {
    if (!this.idb) throw new Error("indexedDB is not available for this instance.");
    return this.idb;
  }

  private afterRaw(raw: string | null | Promise<string | null>, next: (value: string | null) => any): any {
    return isPromise(raw) ? raw.then(next) : next(raw);
  }

  private debugRows(action: string, rows: Array<{ key?: string | null; value?: unknown }>): void {
    if (!this.debug) return;
    const at = new Date().toISOString();
    debugTable(
      rows.map((row) => ({
        instance: this.name,
        storage: this.storeType,
        action,
        key: row.key ?? "",
        value: previewValue(row.value),
        at,
      }))
    );
  }

  private emitWrite(event: {
    action: WriteAction;
    key: string | null;
    value: unknown;
    entries?: Array<{ key: string; value: unknown }>;
  }): void {
    if (this.disposed || this.emitting || this.initDepth > 0 || !this.onWrite) return;
    const payload: WriteHookEvent = {
      name: this.name,
      type: this.storeType,
      environment: this.environment,
      timestamp: Date.now(),
      action: event.action,
      key: event.key,
      value: snapshot(event.value),
    };
    if (event.entries) {
      payload.entries = event.entries.map((entry) => ({
        key: entry.key,
        value: snapshot(entry.value),
      }));
    }
    this.emitting = true;
    try {
      const result = this.onWrite(payload);
      if (isPromise(result)) {
        result.then(noop, (error) => {
          if (this.debug) console.error("[lionxstorage] onWrite failed", error);
        });
      }
    } catch (error) {
      if (this.debug) console.error("[lionxstorage] onWrite failed", error);
    } finally {
      this.emitting = false;
    }
  }
}

function positiveVersion(version: number | null): number {
  const parsed = Number(version);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new Error("indexedDB version must be a positive integer.");
  }
  return parsed;
}

export default LionXStorage;
export { LionXStorage };
