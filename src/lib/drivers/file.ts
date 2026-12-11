import { StorageDriver } from "../types";
import { errorCode } from "../helpers/async";
import { loadNodeModule } from "../helpers/env";
import { assertInsideDirectory, isMissingFile, sha256 } from "../helpers/hash";
import { safeParse } from "../helpers/security";

interface StoredFile {
  k?: unknown;
  v?: unknown;
}

interface NodeFs {
  promises: {
    mkdir(path: string, options: { recursive: boolean; mode: number }): Promise<void>;
    realpath(path: string): Promise<string>;
    readFile(path: string, encoding: "utf8"): Promise<string>;
    readdir(path: string): Promise<string[]>;
    rm(path: string, options: { force: boolean }): Promise<void>;
    open(
      path: string,
      flags: number,
      mode: number
    ): Promise<{ writeFile(data: string): Promise<void>; close(): Promise<void> }>;
    rename(from: string, to: string): Promise<void>;
  };
  constants: { O_WRONLY: number; O_CREAT: number; O_EXCL: number };
}

function nodeModules(): { fs: NodeFs; path: any } {
  return {
    fs: loadNodeModule("fs") as NodeFs,
    path: loadNodeModule("path"),
  };
}

export function createFileDriver(name: string, directory?: string): StorageDriver {
  let rootPromise: Promise<string> | null = null;

  const rootDir = (): Promise<string> => {
    if (!rootPromise) {
      rootPromise = (async () => {
        const { fs, path } = nodeModules();
        const base = path.resolve(directory || path.join(process.cwd(), ".lionxstorage"));
        const resolved = path.resolve(base, name);
        assertInsideDirectory(base, resolved, path.sep);
        await fs.promises.mkdir(resolved, { recursive: true, mode: 0o700 });
        return fs.promises.realpath(resolved);
      })().catch((error) => {
        rootPromise = null;
        throw error;
      });
    }
    return rootPromise;
  };

  const filePath = async (key: string): Promise<{ root: string; file: string; path: any }> => {
    const { path } = nodeModules();
    const root = await rootDir();
    const filename = `${await sha256(key)}.json`;
    if (!/^[a-f0-9]{64}\.json$/.test(filename)) {
      throw new Error("Invalid storage file name.");
    }
    const file = path.resolve(root, filename);
    assertInsideDirectory(root, file, path.sep);
    return { root, file, path };
  };

  return {
    async: true,
    async get(key) {
      const { fs } = nodeModules();
      try {
        const { file } = await filePath(key);
        const parsed = safeParse(await fs.promises.readFile(file, "utf8")) as StoredFile;
        if (!parsed || parsed.k !== key || typeof parsed.v !== "string") return null;
        return parsed.v;
      } catch (error) {
        if (isMissingFile(error)) return null;
        throw error;
      }
    },
    async set(key, raw) {
      const { fs } = nodeModules();
      const { file, path } = await filePath(key);
      const nonce = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
      const tmp = `${file}.${nonce}.tmp`;
      assertInsideDirectory(path.dirname(file), tmp, path.sep);
      const flags = fs.constants.O_WRONLY | fs.constants.O_CREAT | fs.constants.O_EXCL;
      const handle = await fs.promises.open(tmp, flags, 0o600);
      try {
        await handle.writeFile(JSON.stringify({ k: key, v: raw }));
      } catch (error) {
        await handle.close().catch(() => undefined);
        await fs.promises.rm(tmp, { force: true }).catch(() => undefined);
        throw error;
      }
      await handle.close();
      try {
        await fs.promises.rename(tmp, file);
      } catch (error) {
        await fs.promises.rm(tmp, { force: true }).catch(() => undefined);
        throw error;
      }
    },
    async remove(key) {
      const { fs } = nodeModules();
      try {
        const { file } = await filePath(key);
        await fs.promises.rm(file, { force: true });
      } catch (error) {
        if (isMissingFile(error) || errorCode(error) === "ENOENT") return;
        throw error;
      }
    },
    async keys() {
      const { fs } = nodeModules();
      const root = await rootDir();
      let names: string[] = [];
      try {
        names = await fs.promises.readdir(root);
      } catch (error) {
        if (isMissingFile(error)) return [];
        throw error;
      }
      const result: string[] = [];
      for (let index = 0; index < names.length; index += 1) {
        if (!/^[a-f0-9]{64}\.json$/.test(names[index])) continue;
        try {
          const parsed = safeParse(
            await fs.promises.readFile(nodeModules().path.join(root, names[index]), "utf8")
          ) as StoredFile;
          if (parsed && typeof parsed.k === "string") result.push(parsed.k);
        } catch (error) {
          if (!isMissingFile(error)) throw error;
        }
      }
      return result;
    },
    destroy() {
      rootPromise = null;
    },
  };
}
