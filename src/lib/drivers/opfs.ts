import { StorageDriver } from "../types";
import { errorName } from "../helpers/async";
import { safeParse } from "../helpers/security";
import { sha256 } from "../helpers/hash";

interface StoredFile {
  k?: unknown;
  v?: unknown;
}

async function directory(name: string): Promise<FileSystemDirectoryHandle> {
  if (
    typeof navigator === "undefined" ||
    !navigator.storage ||
    typeof navigator.storage.getDirectory !== "function"
  ) {
    throw new Error("Origin private file system is not available in this environment.");
  }
  const root = await navigator.storage.getDirectory();
  return root.getDirectoryHandle(name, { create: true });
}

async function fileName(key: string): Promise<string> {
  return `${await sha256(key)}.json`;
}

export function createOpfsDriver(name: string): StorageDriver {
  return {
    async: true,
    async get(key) {
      try {
        const dir = await directory(name);
        const handle = await dir.getFileHandle(await fileName(key));
        const file = await handle.getFile();
        const parsed = safeParse(await file.text()) as StoredFile;
        if (!parsed || parsed.k !== key || typeof parsed.v !== "string") return null;
        return parsed.v;
      } catch (error) {
        if (errorName(error) === "NotFoundError") return null;
        throw error;
      }
    },
    async set(key, raw) {
      const dir = await directory(name);
      const handle = await dir.getFileHandle(await fileName(key), { create: true });
      const writable = await handle.createWritable();
      try {
        await writable.write(JSON.stringify({ k: key, v: raw }));
      } finally {
        await writable.close();
      }
    },
    async remove(key) {
      try {
        const dir = await directory(name);
        await dir.removeEntry(await fileName(key));
      } catch (error) {
        if (errorName(error) === "NotFoundError") return;
        throw error;
      }
    },
    async keys() {
      const dir = await directory(name);
      const result: string[] = [];
      const iterator = (dir as unknown as { entries?: () => AsyncIterator<[string, FileSystemHandle]> }).entries;
      if (typeof iterator !== "function") return result;
      const cursor = iterator.call(dir) as AsyncIterator<[string, FileSystemHandle]>;
      let step = await cursor.next();
      while (!step.done) {
        const handle = step.value[1];
        if (handle.kind === "file") {
          try {
            const file = await (handle as FileSystemFileHandle).getFile();
            const parsed = safeParse(await file.text()) as StoredFile;
            if (parsed && typeof parsed.k === "string") result.push(parsed.k);
          } catch (error) {
            void error;
          }
        }
        step = await cursor.next();
      }
      return result;
    },
    destroy() {
      return undefined;
    },
  };
}
