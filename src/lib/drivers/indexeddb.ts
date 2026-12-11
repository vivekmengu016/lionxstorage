import { errorMessage } from "../helpers/async";
import { getIndexedDbFactory } from "../helpers/env";

export class IndexedDbStore {
  private db: IDBDatabase | null = null;
  private opening: Promise<IDBDatabase> | null = null;
  private disposed = false;
  private stores: string[] = [];
  private deletes: string[] = [];
  private keyPath = "id";
  private tail: Promise<unknown> = Promise.resolve();

  constructor(
    private databaseName: string,
    private version: number
  ) {}

  init(
    objectStoreNames: string[],
    keyPath = "id",
    deleteObjectStore: string[] = []
  ): Promise<void> {
    this.keyPath = keyPath || "id";
    this.deletes = deleteObjectStore.slice();
    return this.enqueue(async () => {
      this.remember(objectStoreNames);
      await this.openFresh();
    });
  }

  getAll(storeName: string): Promise<any[]> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      const result = await this.request(db, storeName, "readonly", (store) => store.getAll());
      return Array.isArray(result) ? result : [];
    });
  }

  getOne(storeName: string, key: IDBValidKey): Promise<any> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      const result = await this.request(db, storeName, "readonly", (store) => store.get(key));
      return result === undefined ? null : result;
    });
  }

  getMany(storeName: string, keys: IDBValidKey[]): Promise<any[]> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      return this.transaction(db, storeName, "readonly", (store) => {
        return Promise.all(
          keys.map(
            (key) =>
              new Promise<any>((resolve, reject) => {
                const request = store.get(key);
                request.onsuccess = () =>
                  resolve(request.result === undefined ? null : request.result);
                request.onerror = () => reject(request.error || new Error("Failed to read indexedDB."));
              })
          )
        );
      });
    });
  }

  put(storeName: string, value: any): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      await this.transaction(db, storeName, "readwrite", (store) => {
        store.put(value);
        return Promise.resolve();
      });
    });
  }

  putMany(storeName: string, values: any[]): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      await this.transaction(db, storeName, "readwrite", (store) => {
        for (let index = 0; index < values.length; index += 1) store.put(values[index]);
        return Promise.resolve();
      });
    });
  }

  delete(storeName: string, key: IDBValidKey): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      await this.transaction(db, storeName, "readwrite", (store) => {
        store.delete(key);
        return Promise.resolve();
      });
    });
  }

  deleteMany(storeName: string, keys: IDBValidKey[]): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      await this.transaction(db, storeName, "readwrite", (store) => {
        for (let index = 0; index < keys.length; index += 1) store.delete(keys[index]);
        return Promise.resolve();
      });
    });
  }

  clear(storeName: string): Promise<void> {
    return this.enqueue(async () => {
      const db = await this.ensure([storeName]);
      await this.transaction(db, storeName, "readwrite", (store) => {
        store.clear();
        return Promise.resolve();
      });
    });
  }

  destroy(): void {
    this.disposed = true;
    this.opening = null;
    this.stores = [];
    this.deletes = [];
    const db = this.db;
    this.db = null;
    if (!db) return;
    try {
      db.close();
    } catch (error) {
      void error;
    }
  }

  private enqueue<T>(work: () => Promise<T>): Promise<T> {
    const run = this.tail.then(work, work);
    this.tail = run.then(
      () => undefined,
      () => undefined
    );
    return run;
  }

  private remember(names: string[]): void {
    for (let index = 0; index < names.length; index += 1) {
      if (this.stores.indexOf(names[index]) === -1) this.stores.push(names[index]);
    }
  }

  private assertOpen(): void {
    if (this.disposed) {
      throw new Error("This lionxstorage instance has been destroyed.");
    }
  }

  private async ensure(names: string[]): Promise<IDBDatabase> {
    this.assertOpen();
    this.remember(names);
    let db = await this.openFresh();
    const missing = names.filter((name) => !db.objectStoreNames.contains(name));
    if (missing.length === 0) return db;
    db.close();
    this.db = null;
    this.opening = null;
    this.version += 1;
    db = await this.openFresh();
    return db;
  }

  private openFresh(): Promise<IDBDatabase> {
    this.assertOpen();
    if (this.db) return Promise.resolve(this.db);
    if (this.opening) return this.opening;
    const factory = getIndexedDbFactory();
    if (!factory) {
      return Promise.reject(new Error("indexedDB is not available in this environment."));
    }
    const creates = this.stores.slice();
    const removals = this.deletes.slice();
    const keyPath = this.keyPath;

    this.opening = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(this.databaseName, this.version);
      request.onupgradeneeded = () => {
        const db = request.result;
        for (let index = 0; index < creates.length; index += 1) {
          if (!db.objectStoreNames.contains(creates[index])) {
            db.createObjectStore(creates[index], { keyPath });
          }
        }
        for (let index = 0; index < removals.length; index += 1) {
          if (db.objectStoreNames.contains(removals[index])) {
            db.deleteObjectStore(removals[index]);
          }
        }
      };
      request.onsuccess = () => {
        const db = request.result;
        if (this.disposed) {
          db.close();
          reject(new Error("This lionxstorage instance has been destroyed."));
          return;
        }
        this.deletes = [];
        this.db = db;
        this.opening = null;
        db.onversionchange = () => {
          db.close();
          if (this.db === db) this.db = null;
        };
        db.onclose = () => {
          if (this.db === db) this.db = null;
        };
        resolve(db);
      };
      request.onerror = () => {
        this.opening = null;
        reject(new Error(`Failed to open indexedDB: ${errorMessage(request.error)}`));
      };
      request.onblocked = () => {
        this.opening = null;
        reject(new Error("indexedDB open is blocked by another connection."));
      };
    });

    return this.opening;
  }

  private request(
    db: IDBDatabase,
    storeName: string,
    mode: IDBTransactionMode,
    make: (store: IDBObjectStore) => IDBRequest
  ): Promise<any> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      const request = make(transaction.objectStore(storeName));
      request.onsuccess = () => resolve(request.result);
      request.onerror = () =>
        reject(request.error || new Error(`Failed to access indexedDB store '${storeName}'.`));
    });
  }

  private transaction<T>(
    db: IDBDatabase,
    storeName: string,
    mode: IDBTransactionMode,
    run: (store: IDBObjectStore) => Promise<T>
  ): Promise<T> {
    return new Promise((resolve, reject) => {
      const transaction = db.transaction(storeName, mode);
      let result: T;
      let failed = false;
      transaction.oncomplete = () => {
        if (!failed) resolve(result);
      };
      transaction.onerror = () => {
        failed = true;
        reject(transaction.error || new Error(`indexedDB transaction failed for '${storeName}'.`));
      };
      transaction.onabort = () => {
        failed = true;
        reject(transaction.error || new Error(`indexedDB transaction aborted for '${storeName}'.`));
      };
      run(transaction.objectStore(storeName)).then(
        (value) => {
          result = value;
        },
        (error) => {
          failed = true;
          try {
            transaction.abort();
          } catch (abortError) {
            void abortError;
          }
          reject(error);
        }
      );
    });
  }
}
